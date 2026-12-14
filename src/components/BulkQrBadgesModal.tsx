import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  CheckSquare,
  Download,
  FileCode2,
  Globe,
  Grid2x2,
  Grid3x3,
  LayoutGrid,
  Loader2,
  Printer,
  QrCode,
  Scissors,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import type { AppLanguage, LessonProject } from '../types/lesson';
import { buildPublicShareUrl } from '../services/publicUrlService';
import { toggleProjectShareLink } from '../services/projectService';
import { stripAdaptedTitleSuffix } from '../utils/officialPrepHelper';

export type BulkQrTargetTab = 'interactive' | 'competition' | 'game' | 'reel' | 'plan';
export type BulkQrStyleId = 'navy' | 'classic' | 'emerald' | 'plum';
type SheetLayoutMode = 4 | 6 | 9;

interface StylePreset {
  id: BulkQrStyleId;
  labelAr: string;
  labelEn: string;
  dark: string;
  light: string;
  accent: string;
  softBg: string;
}

const STYLE_PRESETS: StylePreset[] = [
  {
    id: 'navy',
    labelAr: 'كحلي أكاديمي',
    labelEn: 'Academic Navy',
    dark: '#0B1F3A',
    light: '#FFFFFF',
    accent: '#C6A253',
    softBg: '#F8FAFC',
  },
  {
    id: 'classic',
    labelAr: 'أسود للطباعة',
    labelEn: 'Classic Print',
    dark: '#111827',
    light: '#FFFFFF',
    accent: '#475569',
    softBg: '#F8FAFC',
  },
  {
    id: 'emerald',
    labelAr: 'أخضر زمردي',
    labelEn: 'Emerald',
    dark: '#065F46',
    light: '#FFFFFF',
    accent: '#10B981',
    softBg: '#ECFDF5',
  },
  {
    id: 'plum',
    labelAr: 'بنفسجي تعليمي',
    labelEn: 'Royal Indigo',
    dark: '#312E81',
    light: '#FFFFFF',
    accent: '#6366F1',
    softBg: '#EEF2FF',
  },
];

interface ResolvedBadgeItem {
  project: LessonProject;
  cleanTitle: string;
  effectiveTarget: BulkQrTargetTab;
  targetLabelAr: string;
  targetLabelEn: string;
  url: string;
  isDemoPreview: boolean;
}

export interface BulkQrBadgesModalProps {
  open: boolean;
  projects: LessonProject[];
  lang: AppLanguage;
  teacherDisplayName: string;
  schoolName?: string;
  isDemoSession: boolean;
  allowPublicSharing: boolean;
  initialStyleId?: BulkQrStyleId;
  onClose: () => void;
  onProjectUpdated: (updated: LessonProject) => void;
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

function resolveTargetForProject(
  project: LessonProject,
  preferred: BulkQrTargetTab
): BulkQrTargetTab {
  if (preferred === 'competition' && !hasCompetition(project)) return 'interactive';
  if (preferred === 'game' && !hasGame(project)) return 'interactive';
  if (preferred === 'reel' && !hasReel(project)) return 'interactive';
  return preferred;
}

function getTargetLabel(target: BulkQrTargetTab): { ar: string; en: string } {
  switch (target) {
    case 'competition':
      return { ar: 'المسابقة الإلكترونية', en: 'Competition' };
    case 'game':
      return { ar: 'اللعبة التعليمية', en: 'Educational Game' };
    case 'reel':
      return { ar: 'ملخص الفيديو (ريلز)', en: 'Summary Reel' };
    case 'plan':
      return { ar: 'ملخص وخطة الدرس', en: 'Lesson Outline' };
    case 'interactive':
    default:
      return { ar: 'الدرس التفاعلي', en: 'Interactive Lesson' };
  }
}

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 2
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
      if (lines.length >= maxLines) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === maxLines) {
    const last = lines[maxLines - 1];
    if (ctx.measureText(last).width > maxWidth) {
      let trimmed = last;
      while (trimmed.length > 3 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
        trimmed = trimmed.slice(0, -1);
      }
      lines[maxLines - 1] = `${trimmed}…`;
    }
  }
  return lines;
}

export const BulkQrBadgesModal: React.FC<BulkQrBadgesModalProps> = ({
  open,
  projects,
  lang,
  teacherDisplayName,
  schoolName,
  isDemoSession,
  allowPublicSharing,
  initialStyleId = 'navy',
  onClose,
  onProjectUpdated,
  onGoSignIn,
}) => {
  const isRtl = lang === 'ar';
  const [preferredTarget, setPreferredTarget] = useState<BulkQrTargetTab>('interactive');
  const [styleId, setStyleId] = useState<BulkQrStyleId>(initialStyleId);
  const [badgesPerPage, setBadgesPerPage] = useState<SheetLayoutMode>(6);
  const [showCutGuides, setShowCutGuides] = useState(true);
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const [generatingQrs, setGeneratingQrs] = useState(false);
  const [activatingAll, setActivatingAll] = useState(false);
  const [exportingPng, setExportingPng] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [statusNote, setStatusNote] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Sync theme when opening
  useEffect(() => {
    if (open) {
      setStyleId(initialStyleId);
      setStatusNote('');
      setErrorMsg('');
    }
  }, [open, initialStyleId]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const activeStyle = useMemo(
    () => STYLE_PRESETS.find((p) => p.id === styleId) || STYLE_PRESETS[0],
    [styleId]
  );

  // Active lesson links: live shared projects for real accounts, or demo previews in demo mode
  const activeProjects = useMemo(() => {
    if (isDemoSession) return projects;
    return projects.filter((p) => Boolean(p.isShared && p.shareToken));
  }, [projects, isDemoSession]);

  const inactiveProjects = useMemo(() => {
    if (isDemoSession) return [];
    return projects.filter((p) => !(p.isShared && p.shareToken) && !p.isDemoSample);
  }, [projects, isDemoSession]);

  // Default-select all active lessons when modal opens or active list changes
  useEffect(() => {
    if (!open) return;
    setSelectedIds((prev) => {
      const next: Record<string, boolean> = {};
      for (const proj of activeProjects) {
        next[proj.id] = prev[proj.id] !== undefined ? prev[proj.id] : true;
      }
      return next;
    });
  }, [open, activeProjects]);

  const resolvedBadges = useMemo<ResolvedBadgeItem[]>(() => {
    return activeProjects.map((project) => {
      const effectiveTarget = resolveTargetForProject(project, preferredTarget);
      const targetLabels = getTargetLabel(effectiveTarget);
      const isSharedLive = Boolean(project.isShared && project.shareToken && !isDemoSession);
      const url = isSharedLive && project.shareToken
        ? (() => {
            const base = buildPublicShareUrl(`/?share=${encodeURIComponent(project.shareToken)}`);
            return effectiveTarget === 'interactive'
              ? base
              : `${base}&tab=${encodeURIComponent(effectiveTarget)}`;
          })()
        : buildPublicShareUrl(
            `/?demo_preview=${encodeURIComponent(project.id)}&tab=${encodeURIComponent(
              effectiveTarget
            )}`
          );

      return {
        project,
        cleanTitle: stripAdaptedTitleSuffix(project.title) || project.title,
        effectiveTarget,
        targetLabelAr: targetLabels.ar,
        targetLabelEn: targetLabels.en,
        url,
        isDemoPreview: !isSharedLive,
      };
    });
  }, [activeProjects, preferredTarget, isDemoSession]);

  const selectedBadges = useMemo(
    () => resolvedBadges.filter((item) => selectedIds[item.project.id] !== false),
    [resolvedBadges, selectedIds]
  );

  // Generate crisp QR images in parallel for all active lessons
  useEffect(() => {
    if (!open || resolvedBadges.length === 0) {
      setQrMap({});
      return;
    }
    let cancelled = false;
    setGeneratingQrs(true);

    Promise.all(
      resolvedBadges.map(async (badge) => {
        const dataUrl = await QRCode.toDataURL(badge.url, {
          width: 440,
          margin: 2,
          errorCorrectionLevel: 'H',
          color: {
            dark: activeStyle.dark,
            light: activeStyle.light,
          },
        });
        return [badge.project.id, dataUrl] as const;
      })
    )
      .then((entries) => {
        if (cancelled) return;
        const map: Record<string, string> = {};
        for (const [id, dataUrl] of entries) {
          map[id] = dataUrl;
        }
        setQrMap(map);
      })
      .catch(() => {
        if (!cancelled) {
          setErrorMsg(
            isRtl
              ? 'تعذّر توليد بعض رموز QR. يرجى المحاولة مرة أخرى.'
              : 'Could not generate some QR codes. Please try again.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setGeneratingQrs(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, resolvedBadges, activeStyle.dark, activeStyle.light, isRtl]);

  if (!open) return null;

  const allSelected =
    resolvedBadges.length > 0 && selectedBadges.length === resolvedBadges.length;

  const handleToggleAll = () => {
    const nextValue = !allSelected;
    const next: Record<string, boolean> = {};
    for (const item of resolvedBadges) {
      next[item.project.id] = nextValue;
    }
    setSelectedIds(next);
  };

  const handleToggleSingle = (id: string) => {
    setSelectedIds((prev) => ({
      ...prev,
      [id]: prev[id] === false ? true : false,
    }));
  };

  const handleActivateAllLinks = async () => {
    if (isDemoSession || !allowPublicSharing || inactiveProjects.length === 0) return;
    setActivatingAll(true);
    setErrorMsg('');
    setStatusNote('');
    let activatedCount = 0;

    try {
      for (const proj of inactiveProjects) {
        const token = await toggleProjectShareLink(proj, teacherDisplayName, true);
        const updated: LessonProject = {
          ...proj,
          isShared: true,
          shareToken: token || proj.shareToken,
        };
        onProjectUpdated(updated);
        activatedCount += 1;
      }
      setStatusNote(
        isRtl
          ? `تم تفعيل روابط الطلاب لـ ${activatedCount} درس بنجاح وأصبحت بطاقات QR جاهزة للطباعة.`
          : `Activated student links for ${activatedCount} lesson(s). Printable QR badges are ready.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isRtl
          ? 'تعذّر تفعيل بعض الروابط. يرجى التحقق من الاتصال والمحاولة مرة أخرى.'
          : 'Could not activate all links. Please check your connection and try again.'
      );
    } finally {
      setActivatingAll(false);
    }
  };

  const buildPrintableHtmlDocument = (includeToolbar: boolean): string => {
    const pages = chunkArray(selectedBadges, badgesPerPage);
    const cols = badgesPerPage === 9 ? 3 : 2;
    const rows = badgesPerPage === 4 ? 2 : 3;
    const qrBoxMm = badgesPerPage === 4 ? 54 : badgesPerPage === 6 ? 41 : 31;
    const titleSizePt = badgesPerPage === 4 ? 13.5 : badgesPerPage === 6 ? 11.5 : 9.5;
    const kickerSizePt = badgesPerPage === 4 ? 9 : badgesPerPage === 6 ? 8 : 7;
    const metaSizePt = badgesPerPage === 4 ? 9 : badgesPerPage === 6 ? 8 : 7;
    const footerIssuer = schoolName || teacherDisplayName || (isRtl ? 'المعلم الذكي' : 'Smart Teacher');
    const scanPrompt = isRtl
      ? 'امسح الرمز بكاميرا هاتفك للدخول المباشر'
      : 'Scan with phone camera to join instantly';
    const docTitle = isRtl
      ? `بطاقات رموز QR للدروس المفعّلة (${selectedBadges.length})`
      : `Printable Lesson QR Badges (${selectedBadges.length})`;

    const pagesHtml = pages
      .map((pageItems, pageIndex) => {
        const badgesHtml = pageItems
          .map((item) => {
            const qrSrc = qrMap[item.project.id] || '';
            const targetText = isRtl ? item.targetLabelAr : item.targetLabelEn;
            const subjectGrade = [item.project.subject, item.project.grade]
              .filter(Boolean)
              .join(' · ');
            const shortUrl =
              item.url.length > 46 ? `${item.url.slice(0, 43)}...` : item.url;

            return `
              <article class="badge ${showCutGuides ? 'badge-cut' : ''}">
                <header class="badge-header">
                  <div class="badge-kicker">${escapeHtml(targetText)}</div>
                  <h2 class="badge-title">${escapeHtml(item.cleanTitle)}</h2>
                </header>
                <div class="badge-accent"></div>
                <div class="badge-body">
                  <div class="qr-frame">
                    ${
                      qrSrc
                        ? `<img src="${qrSrc}" alt="QR" class="qr-img" />`
                        : `<div class="qr-empty">QR</div>`
                    }
                  </div>
                  <p class="scan-note">${escapeHtml(scanPrompt)}</p>
                </div>
                <footer class="badge-footer">
                  <div class="badge-meta">${escapeHtml(subjectGrade || footerIssuer)}</div>
                  <div class="badge-submeta">${escapeHtml(footerIssuer)}</div>
                  <div class="badge-url" dir="ltr">${escapeHtml(shortUrl)}</div>
                </footer>
              </article>
            `;
          })
          .join('');

        return `
          <section class="a4-sheet ${pageIndex < pages.length - 1 ? 'page-break' : ''}">
            <div class="sheet-top-bar">
              <span>${escapeHtml(docTitle)}</span>
              <span>${
                isRtl
                  ? `صفحة ${pageIndex + 1} من ${pages.length}`
                  : `Page ${pageIndex + 1} of ${pages.length}`
              }</span>
            </div>
            <div class="badge-grid">
              ${badgesHtml}
            </div>
          </section>
        `;
      })
      .join('');

    const toolbarHtml = includeToolbar
      ? `
        <div class="no-print-bar">
          <div>
            <strong>${escapeHtml(docTitle)}</strong>
            <span class="bar-sub">${escapeHtml(
              isRtl
                ? `${pages.length} صفحة A4 جاهزة للطباعة والقص`
                : `${pages.length} A4 page(s) ready to print and cut`
            )}</span>
          </div>
          <button type="button" onclick="window.print()" class="print-btn">
            ${escapeHtml(isRtl ? 'طباعة البطاقات (A4)' : 'Print QR Badges (A4)')}
          </button>
        </div>
      `
      : '';

    return `<!DOCTYPE html>
<html lang="${isRtl ? 'ar' : 'en'}" dir="${isRtl ? 'rtl' : 'ltr'}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(docTitle)}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 10mm;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    body {
      margin: 0;
      padding: 0;
      font-family: "IBM Plex Sans Arabic", "Tajawal", "Segoe UI", Tahoma, Arial, sans-serif;
      background: #E2E8F0;
      color: #0B1F3A;
    }
    .no-print-bar {
      position: sticky;
      top: 0;
      z-index: 20;
      background: #0B1F3A;
      color: #FFFFFF;
      padding: 12px 20px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      font-size: 14px;
    }
    .bar-sub {
      display: inline-block;
      margin-inline-start: 10px;
      font-size: 12px;
      color: #CBD5E1;
    }
    .print-btn {
      background: #C6A253;
      color: #0B1F3A;
      border: none;
      border-radius: 8px;
      padding: 8px 16px;
      font-weight: 800;
      font-size: 13px;
      cursor: pointer;
      font-family: inherit;
    }
    .a4-sheet {
      width: 190mm;
      min-height: 274mm;
      margin: 12px auto;
      background: #FFFFFF;
      padding: 4mm;
      display: flex;
      flex-direction: column;
      box-shadow: 0 8px 30px rgba(15, 23, 42, 0.12);
    }
    .sheet-top-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 8.5pt;
      font-weight: 700;
      color: #64748B;
      padding-bottom: 3mm;
      margin-bottom: 3mm;
      border-bottom: 0.4mm solid #E2E8F0;
    }
    .badge-grid {
      flex: 1;
      display: grid;
      grid-template-columns: repeat(${cols}, minmax(0, 1fr));
      grid-template-rows: repeat(${rows}, minmax(0, 1fr));
      gap: 4.5mm;
    }
    .badge {
      border: 0.45mm solid #CBD5E1;
      border-radius: 3.5mm;
      overflow: hidden;
      display: flex;
      flex-direction: column;
      background: #FFFFFF;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .badge-cut {
      border: 0.45mm dashed #94A3B8;
    }
    .badge-header {
      background: ${activeStyle.dark};
      color: #FFFFFF;
      padding: 3.2mm 3.5mm 2.8mm;
      text-align: center;
    }
    .badge-kicker {
      color: ${activeStyle.accent};
      font-size: ${kickerSizePt}pt;
      font-weight: 800;
      letter-spacing: 0.02em;
      margin-bottom: 1mm;
    }
    .badge-title {
      margin: 0;
      font-size: ${titleSizePt}pt;
      font-weight: 800;
      line-height: 1.3;
      color: #FFFFFF;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .badge-accent {
      height: 1.1mm;
      background: ${activeStyle.accent};
      width: 100%;
    }
    .badge-body {
      flex: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 3mm 3mm 2mm;
      gap: 2mm;
    }
    .qr-frame {
      padding: 2mm;
      border: 0.35mm solid #E2E8F0;
      border-radius: 2.5mm;
      background: #FFFFFF;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .qr-img {
      width: ${qrBoxMm}mm;
      height: ${qrBoxMm}mm;
      display: block;
      object-fit: contain;
    }
    .scan-note {
      margin: 0;
      font-size: ${metaSizePt}pt;
      font-weight: 700;
      color: #334155;
      text-align: center;
    }
    .badge-footer {
      border-top: 0.3mm solid #E2E8F0;
      background: #F8FAFC;
      padding: 2mm 3mm;
      text-align: center;
    }
    .badge-meta {
      font-size: ${metaSizePt}pt;
      font-weight: 700;
      color: #0B1F3A;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .badge-submeta {
      font-size: ${Math.max(metaSizePt - 1, 6.5)}pt;
      color: #64748B;
      margin-top: 0.5mm;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .badge-url {
      font-size: 6pt;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      color: #94A3B8;
      margin-top: 0.6mm;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .page-break {
      page-break-after: always;
      break-after: page;
    }
    @media print {
      body {
        background: #FFFFFF;
      }
      .no-print-bar {
        display: none !important;
      }
      .a4-sheet {
        margin: 0;
        width: 100%;
        min-height: 274mm;
        padding: 0;
        box-shadow: none;
      }
    }
  </style>
</head>
<body>
  ${toolbarHtml}
  ${pagesHtml}
</body>
</html>`;
  };

  const handlePrintBadges = () => {
    if (selectedBadges.length === 0) return;
    setPrinting(true);
    setErrorMsg('');
    try {
      const html = buildPrintableHtmlDocument(false);
      const iframe = document.createElement('iframe');
      iframe.setAttribute('aria-hidden', 'true');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      document.body.appendChild(iframe);

      const frameWin = iframe.contentWindow;
      const frameDoc = frameWin?.document;
      if (!frameWin || !frameDoc) {
        document.body.removeChild(iframe);
        setPrinting(false);
        return;
      }

      frameDoc.open();
      frameDoc.write(html);
      frameDoc.close();

      window.setTimeout(() => {
        try {
          frameWin.focus();
          frameWin.print();
        } finally {
          window.setTimeout(() => {
            if (iframe.parentNode) {
              iframe.parentNode.removeChild(iframe);
            }
            setPrinting(false);
          }, 900);
        }
      }, 320);
    } catch {
      setPrinting(false);
      setErrorMsg(
        isRtl
          ? 'تعذّر فتح نافذة الطباعة. يمكنك استخدام خيار تنزيل الورقة القابلة للطباعة (HTML أو PNG).'
          : 'Could not launch print dialog. You can download the printable sheet (HTML or PNG) instead.'
      );
    }
  };

  const handleDownloadPrintableHtml = () => {
    if (selectedBadges.length === 0) return;
    const html = buildPrintableHtmlDocument(true);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateTag = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `QR_Badges_Sheet_${selectedBadges.length}_${dateTag}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    setStatusNote(
      isRtl
        ? `تم تنزيل ورقة بطاقات QR الجاهزة للطباعة (${selectedBadges.length} بطاقة).`
        : `Downloaded printable A4 QR badges sheet (${selectedBadges.length} badge${selectedBadges.length === 1 ? '' : 's'}).`
    );
  };

  const handleDownloadPngSheets = async () => {
    if (selectedBadges.length === 0) return;
    setExportingPng(true);
    setErrorMsg('');
    try {
      const pages = chunkArray(selectedBadges, badgesPerPage);
      const cols = badgesPerPage === 9 ? 3 : 2;
      const rows = badgesPerPage === 4 ? 2 : 3;
      // High-res A4 portrait at 200 DPI
      const W = 1654;
      const H = 2339;
      const marginX = 76;
      const topBarY = 58;
      const gridTop = 104;
      const gridBottom = H - 72;
      const gap = 36;
      const cardW = (W - marginX * 2 - gap * (cols - 1)) / cols;
      const cardH = (gridBottom - gridTop - gap * (rows - 1)) / rows;
      const footerIssuer =
        schoolName || teacherDisplayName || (isRtl ? 'المعلم الذكي' : 'Smart Teacher');
      const scanPrompt = isRtl
        ? 'امسح بكاميرا هاتفك للدخول المباشر'
        : 'Scan with your phone camera';
      const dateTag = new Date().toISOString().slice(0, 10);

      for (let pageIdx = 0; pageIdx < pages.length; pageIdx++) {
        const pageItems = pages[pageIdx];
        const canvas = document.createElement('canvas');
        canvas.width = W;
        canvas.height = H;
        const ctx = canvas.getContext('2d');
        if (!ctx) continue;

        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, W, H);

        // Sheet header line
        ctx.direction = isRtl ? 'rtl' : 'ltr';
        ctx.fillStyle = '#475569';
        ctx.font = 'bold 24px "IBM Plex Sans Arabic", "Tajawal", sans-serif';
        ctx.textAlign = isRtl ? 'right' : 'left';
        const headerLabel = isRtl
          ? `بطاقات رموز QR للدروس المفعّلة · ${footerIssuer}`
          : `Printable Lesson QR Badges · ${footerIssuer}`;
        ctx.fillText(headerLabel, isRtl ? W - marginX : marginX, topBarY);

        ctx.textAlign = isRtl ? 'left' : 'right';
        const pageLabel = isRtl
          ? `صفحة ${pageIdx + 1} من ${pages.length}`
          : `Page ${pageIdx + 1} of ${pages.length}`;
        ctx.fillText(pageLabel, isRtl ? marginX : W - marginX, topBarY);

        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(marginX, 78);
        ctx.lineTo(W - marginX, 78);
        ctx.stroke();

        for (let i = 0; i < pageItems.length; i++) {
          const item = pageItems[i];
          const col = i % cols;
          const row = Math.floor(i / cols);
          const visualCol = isRtl ? cols - 1 - col : col;
          const x = marginX + visualCol * (cardW + gap);
          const y = gridTop + row * (cardH + gap);

          // Card surface
          ctx.save();
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(x, y, cardW, cardH);

          // Header band
          const headerH = badgesPerPage === 9 ? 130 : badgesPerPage === 6 ? 154 : 186;
          ctx.fillStyle = activeStyle.dark;
          ctx.fillRect(x, y, cardW, headerH);

          // Accent line
          ctx.fillStyle = activeStyle.accent;
          ctx.fillRect(x, y + headerH, cardW, 7);

          // Header text
          ctx.direction = isRtl ? 'rtl' : 'ltr';
          ctx.textAlign = 'center';
          ctx.fillStyle = activeStyle.accent;
          const kickerFontSize = badgesPerPage === 9 ? 18 : badgesPerPage === 6 ? 21 : 24;
          ctx.font = `bold ${kickerFontSize}px "IBM Plex Sans Arabic", "Tajawal", sans-serif`;
          ctx.fillText(
            isRtl ? item.targetLabelAr : item.targetLabelEn,
            x + cardW / 2,
            y + (badgesPerPage === 9 ? 36 : 44)
          );

          ctx.fillStyle = '#FFFFFF';
          const titleFontSize = badgesPerPage === 9 ? 22 : badgesPerPage === 6 ? 28 : 34;
          ctx.font = `bold ${titleFontSize}px "IBM Plex Sans Arabic", "Tajawal", sans-serif`;
          const titleLines = wrapCanvasText(ctx, item.cleanTitle, cardW - 44, 2);
          const titleStartY = y + (badgesPerPage === 9 ? 74 : badgesPerPage === 6 ? 90 : 106);
          const lineStep = badgesPerPage === 9 ? 30 : badgesPerPage === 6 ? 38 : 44;
          titleLines.forEach((line, lIdx) => {
            ctx.fillText(line, x + cardW / 2, titleStartY + lIdx * lineStep);
          });

          // QR image
          const footerH = badgesPerPage === 9 ? 96 : 112;
          const bodyTop = y + headerH + 7;
          const bodyH = cardH - headerH - 7 - footerH;
          const qrSize = Math.min(cardW - 88, bodyH - 74);
          const qrX = x + (cardW - qrSize) / 2;
          const qrY = bodyTop + Math.max(16, (bodyH - qrSize - 42) / 2);

          const qrSrc = qrMap[item.project.id];
          if (qrSrc) {
            const img = await new Promise<HTMLImageElement>((resolve, reject) => {
              const el = new Image();
              el.onload = () => resolve(el);
              el.onerror = reject;
              el.src = qrSrc;
            });
            ctx.strokeStyle = '#E2E8F0';
            ctx.lineWidth = 2;
            ctx.strokeRect(qrX - 12, qrY - 12, qrSize + 24, qrSize + 24);
            ctx.drawImage(img, qrX, qrY, qrSize, qrSize);
          }

          // Scan prompt
          ctx.fillStyle = '#334155';
          const promptFontSize = badgesPerPage === 9 ? 17 : 20;
          ctx.font = `bold ${promptFontSize}px "IBM Plex Sans Arabic", "Tajawal", sans-serif`;
          ctx.fillText(scanPrompt, x + cardW / 2, qrY + qrSize + 36);

          // Footer band
          const footerY = y + cardH - footerH;
          ctx.fillStyle = '#F8FAFC';
          ctx.fillRect(x, footerY, cardW, footerH);
          ctx.strokeStyle = '#E2E8F0';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(x, footerY);
          ctx.lineTo(x + cardW, footerY);
          ctx.stroke();

          const subjectGrade = [item.project.subject, item.project.grade]
            .filter(Boolean)
            .join(' · ');
          ctx.fillStyle = '#0B1F3A';
          const metaFontSize = badgesPerPage === 9 ? 17 : 20;
          ctx.font = `bold ${metaFontSize}px "IBM Plex Sans Arabic", "Tajawal", sans-serif`;
          const metaLine = wrapCanvasText(ctx, subjectGrade || footerIssuer, cardW - 36, 1)[0] || '';
          ctx.fillText(metaLine, x + cardW / 2, footerY + 38);

          ctx.fillStyle = '#64748B';
          ctx.font = `600 ${metaFontSize - 2}px "IBM Plex Sans Arabic", "Tajawal", sans-serif`;
          const subLine = wrapCanvasText(ctx, footerIssuer, cardW - 36, 1)[0] || '';
          ctx.fillText(subLine, x + cardW / 2, footerY + 72);

          // Cut border
          ctx.strokeStyle = showCutGuides ? '#94A3B8' : '#CBD5E1';
          ctx.lineWidth = 2.5;
          if (showCutGuides) {
            ctx.setLineDash([12, 8]);
          }
          ctx.strokeRect(x, y, cardW, cardH);
          ctx.restore();
        }

        const pngUrl = canvas.toDataURL('image/png');
        const a = document.createElement('a');
        const pageSuffix = pages.length > 1 ? `_P${pageIdx + 1}` : '';
        a.href = pngUrl;
        a.download = `QR_Badges_A4${pageSuffix}_${dateTag}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);

        if (pages.length > 1 && pageIdx < pages.length - 1) {
          await new Promise((r) => window.setTimeout(r, 180));
        }
      }

      setStatusNote(
        isRtl
          ? `تم تنزيل ${pages.length} صورة A4 عالية الدقة لبطاقات QR.`
          : `Downloaded ${pages.length} high-resolution A4 QR badge sheet image(s).`
      );
    } catch {
      setErrorMsg(
        isRtl
          ? 'تعذّر تصدير صورة الورقة. جرب الطباعة المباشرة أو تنزيل HTML.'
          : 'Could not export PNG sheet. Try Print A4 or Download Printable HTML instead.'
      );
    } finally {
      setExportingPng(false);
    }
  };

  const pageCount = Math.max(1, Math.ceil(selectedBadges.length / badgesPerPage));

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      dir={isRtl ? 'rtl' : 'ltr'}
      role="dialog"
      aria-modal="true"
      aria-labelledby="bulk-qr-badges-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl max-h-[92vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-[#0B1F3A] text-white flex items-start justify-between gap-4 shrink-0">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <QrCode className="w-5 h-5 text-[#C6A253] shrink-0" />
              <h2 id="bulk-qr-badges-title" className="text-base sm:text-lg font-extrabold">
                {isRtl
                  ? 'تصدير بطاقات QR جماعي قابلة للطباعة'
                  : 'Bulk Printable QR Badges Studio'}
              </h2>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              {isRtl
                ? 'ولّد واطبع ورقة A4 مرتّبة تحتوي على بطاقات QR مع خطوط القص لجميع روابط الدروس المفعّلة دفعة واحدة.'
                : 'Instantly generate and print an A4 sheet of scannable QR badges with cut guides for all active lesson links.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isRtl ? 'إغلاق' : 'Close'}
            className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {isDemoSession && (
            <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>
                  {isRtl
                    ? 'أنت في وضع المعاينة التجريبية — يمكنك طباعة بطاقات معاينة الآن أو تسجيل الدخول لتفعيل روابط سحابية حقيقية لطلابك.'
                    : 'Demo preview mode — print preview badges now or sign in to activate live cloud student links.'}
                </span>
              </div>
              <button
                type="button"
                onClick={onGoSignIn}
                className="px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white font-bold text-[11px] hover:bg-slate-800 whitespace-nowrap"
              >
                {isRtl ? 'تسجيل الدخول' : 'Sign In'}
              </button>
            </div>
          )}

          {resolvedBadges.length === 0 ? (
            <div className="p-8 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-[#F7F9FC] dark:bg-slate-950/50 text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-[var(--brand-primary)] text-[var(--brand-accent)] flex items-center justify-center mx-auto">
                <QrCode className="w-7 h-7" />
              </div>
              <div className="space-y-1.5 max-w-md mx-auto">
                <h3 className="text-sm font-extrabold text-[#0B1F3A] dark:text-white">
                  {isRtl
                    ? 'لا توجد روابط دروس مفعّلة للطلاب حاليًا'
                    : 'No Active Student Lesson Links Yet'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {projects.length === 0
                    ? isRtl
                      ? 'أنشئ درسك الأول أولًا لتتمكن من توليد بطاقات QR للطلاب.'
                      : 'Create your first lesson to generate printable student QR badges.'
                    : isRtl
                    ? `لديك ${inactiveProjects.length} درس خاص لم يُفعّل رابطه بعد. يمكنك تفعيل روابط جميع الدروس بنقرة واحدة لتوليد بطاقات QR القابلة للطباعة فورًا.`
                    : `You have ${inactiveProjects.length} private lesson(s). Activate links for all lessons in one click to instantly generate printable QR badges.`}
                </p>
              </div>
              {!isDemoSession && allowPublicSharing && inactiveProjects.length > 0 && (
                <button
                  type="button"
                  disabled={activatingAll}
                  onClick={() => void handleActivateAllLinks()}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--brand-primary)] text-white text-xs font-bold hover:bg-[var(--brand-primary-hover)] disabled:opacity-60"
                >
                  {activatingAll ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Globe className="w-4 h-4 text-[var(--brand-accent)]" />
                  )}
                  <span>
                    {activatingAll
                      ? isRtl
                        ? 'جارٍ تفعيل روابط الدروس...'
                        : 'Activating Lesson Links...'
                      : isRtl
                      ? `تفعيل روابط جميع الدروس (${inactiveProjects.length}) وتوليد البطاقات`
                      : `Activate All Lesson Links (${inactiveProjects.length}) & Generate Badges`}
                  </span>
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Configuration Controls */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 p-4 rounded-xl bg-[#F7F9FC] dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                {/* Destination */}
                <div className="lg:col-span-4 space-y-1.5">
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    {isRtl ? 'وجهة المسح الافتراضية' : 'Default Scan Destination'}
                  </label>
                  <select
                    value={preferredTarget}
                    onChange={(e) => setPreferredTarget(e.target.value as BulkQrTargetTab)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[var(--brand-primary)]"
                  >
                    <option value="interactive">
                      {isRtl ? 'الدرس التفاعلي (الافتراضي)' : 'Interactive Lesson (Default)'}
                    </option>
                    <option value="competition">
                      {isRtl
                        ? 'المسابقة الإلكترونية (مع بديل تلقائي للدرس)'
                        : 'Competition (auto-fallback to lesson)'}
                    </option>
                    <option value="game">
                      {isRtl
                        ? 'اللعبة التعليمية (مع بديل تلقائي للدرس)'
                        : 'Educational Game (auto-fallback)'}
                    </option>
                    <option value="reel">
                      {isRtl
                        ? 'فيديو ريلز (مع بديل تلقائي للدرس)'
                        : 'Summary Reel (auto-fallback)'}
                    </option>
                    <option value="plan">
                      {isRtl ? 'ملخص وخطة الدرس' : 'Lesson Outline'}
                    </option>
                  </select>
                </div>

                {/* Layout Density */}
                <div className="lg:col-span-4 space-y-1.5">
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    {isRtl ? 'توزيع البطاقات في ورقة A4' : 'A4 Sheet Layout'}
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { value: 4 as SheetLayoutMode, labelAr: '4 / صفحة', labelEn: '4 / page', icon: Grid2x2 },
                        { value: 6 as SheetLayoutMode, labelAr: '6 / صفحة', labelEn: '6 / page', icon: LayoutGrid },
                        { value: 9 as SheetLayoutMode, labelAr: '9 / صفحة', labelEn: '9 / page', icon: Grid3x3 },
                      ]
                    ).map((opt) => {
                      const Icon = opt.icon;
                      const active = badgesPerPage === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setBadgesPerPage(opt.value)}
                          className={`inline-flex items-center justify-center gap-1 px-2 py-2 rounded-lg border text-[11px] font-bold transition-colors whitespace-nowrap ${
                            active
                              ? 'bg-[var(--brand-primary)] border-[var(--brand-primary)] text-white'
                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-300'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5 shrink-0" />
                          <span>{isRtl ? opt.labelAr : opt.labelEn}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Theme & Cut Guides */}
                <div className="lg:col-span-4 space-y-1.5">
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    {isRtl ? 'لون البطاقات وخطوط القص' : 'Badge Theme & Cut Guides'}
                  </label>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {STYLE_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setStyleId(preset.id)}
                        title={isRtl ? preset.labelAr : preset.labelEn}
                        className={`inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border text-[11px] font-bold transition-colors ${
                          styleId === preset.id
                            ? 'border-[var(--brand-primary)] bg-white dark:bg-slate-800 text-[#0B1F3A] dark:text-white ring-1 ring-[var(--brand-primary)]'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <span
                          className="w-3 h-3 rounded-xs shrink-0"
                          style={{ backgroundColor: preset.dark }}
                        />
                      </button>
                    ))}

                    <button
                      type="button"
                      onClick={() => setShowCutGuides((v) => !v)}
                      className={`ms-auto inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg border text-[11px] font-bold transition-colors whitespace-nowrap ${
                        showCutGuides
                          ? 'border-[var(--brand-accent-strong)] bg-[var(--brand-accent-soft)]/50 text-[#0B1F3A] dark:text-white'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <Scissors className="w-3.5 h-3.5 shrink-0" />
                      <span>{isRtl ? 'خطوط القص' : 'Cut Guides'}</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Selection & Activation Summary Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={handleToggleAll}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:text-[var(--brand-accent-strong)] transition-colors"
                  >
                    {allSelected ? (
                      <CheckSquare className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-400" />
                    )}
                    <span>
                      {allSelected
                        ? isRtl
                          ? 'إلغاء تحديد الكل'
                          : 'Deselect All'
                        : isRtl
                        ? 'تحديد جميع الروابط المفعّلة'
                        : 'Select All Active Links'}
                    </span>
                  </button>

                  <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                    {isRtl
                      ? `المحدد للطباعة: ${selectedBadges.length} من ${resolvedBadges.length} · ${pageCount} صفحة A4`
                      : `Selected: ${selectedBadges.length} of ${resolvedBadges.length} · ${pageCount} A4 page${pageCount === 1 ? '' : 's'}`}
                  </span>
                </div>

                {!isDemoSession && allowPublicSharing && inactiveProjects.length > 0 && (
                  <button
                    type="button"
                    disabled={activatingAll}
                    onClick={() => void handleActivateAllLinks()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[var(--brand-accent-strong)] disabled:opacity-60"
                  >
                    {activatingAll ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Globe className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    )}
                    <span>
                      {isRtl
                        ? `تفعيل ${inactiveProjects.length} درس إضافي غير مفعّل`
                        : `Activate ${inactiveProjects.length} More Private Lesson(s)`}
                    </span>
                  </button>
                )}
              </div>

              {/* Badges Preview Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {resolvedBadges.map((item) => {
                  const isSelected = selectedIds[item.project.id] !== false;
                  const qrSrc = qrMap[item.project.id];
                  const subjectGrade = [item.project.subject, item.project.grade]
                    .filter(Boolean)
                    .join(' · ');

                  return (
                    <div
                      key={item.project.id}
                      onClick={() => handleToggleSingle(item.project.id)}
                      role="checkbox"
                      aria-checked={isSelected}
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === ' ' || e.key === 'Enter') {
                          e.preventDefault();
                          handleToggleSingle(item.project.id);
                        }
                      }}
                      className={`group relative rounded-xl overflow-hidden bg-white dark:bg-slate-950 transition-all cursor-pointer select-none ${
                        showCutGuides ? 'border-2 border-dashed' : 'border'
                      } ${
                        isSelected
                          ? 'border-[var(--brand-primary)] dark:border-[var(--brand-accent)] shadow-sm'
                          : 'border-slate-200 dark:border-slate-800 opacity-50 hover:opacity-80'
                      }`}
                    >
                      {/* Selection Checkmark Indicator */}
                      <span
                        className={`absolute top-2.5 end-2.5 z-10 w-5 h-5 rounded-md flex items-center justify-center transition-colors ${
                          isSelected
                            ? 'bg-emerald-500 text-white shadow-xs'
                            : 'bg-white/20 text-white/70 border border-white/40'
                        }`}
                      >
                        {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                      </span>

                      {/* Badge Header */}
                      <div
                        className="px-4 py-3 text-center pe-9"
                        style={{ backgroundColor: activeStyle.dark }}
                      >
                        <p
                          className="text-[10px] font-extrabold tracking-wide truncate"
                          style={{ color: activeStyle.accent }}
                        >
                          {isRtl ? item.targetLabelAr : item.targetLabelEn}
                        </p>
                        <h3 className="text-xs font-extrabold text-white line-clamp-2 mt-0.5 min-h-[2rem] leading-snug">
                          {item.cleanTitle}
                        </h3>
                      </div>

                      {/* Gold/Accent Divider */}
                      <div className="h-1 w-full" style={{ backgroundColor: activeStyle.accent }} />

                      {/* QR Body */}
                      <div className="p-4 flex flex-col items-center gap-2 bg-white">
                        <div className="w-36 h-36 rounded-lg border border-slate-200 p-2 bg-white flex items-center justify-center">
                          {generatingQrs && !qrSrc ? (
                            <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
                          ) : qrSrc ? (
                            <img
                              src={qrSrc}
                              alt={`QR ${item.cleanTitle}`}
                              className="w-full h-full object-contain"
                            />
                          ) : (
                            <QrCode className="w-8 h-8 text-slate-300" />
                          )}
                        </div>
                        <p className="text-[10px] font-bold text-slate-600 text-center">
                          {isRtl
                            ? 'امسح الرمز بكاميرا هاتفك للدخول المباشر'
                            : 'Scan with your phone camera'}
                        </p>
                      </div>

                      {/* Footer Meta */}
                      <div className="px-3 py-2 bg-slate-50 dark:bg-slate-900 border-t border-slate-100 dark:border-slate-800 text-center space-y-0.5">
                        <p className="text-[11px] font-bold text-[#0B1F3A] dark:text-slate-100 truncate">
                          {subjectGrade || teacherDisplayName}
                        </p>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                          {schoolName || teacherDisplayName}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {statusNote && (
            <p className="text-xs font-bold text-emerald-700 dark:text-emerald-400">{statusNote}</p>
          )}
          {errorMsg && (
            <p className="text-xs font-bold text-rose-600 dark:text-rose-400">{errorMsg}</p>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-4 border-t border-slate-200 dark:border-slate-800 bg-[#F7F9FC] dark:bg-slate-950 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white"
          >
            {isRtl ? 'إغلاق' : 'Close'}
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={selectedBadges.length === 0 || generatingQrs || exportingPng}
              onClick={() => void handleDownloadPngSheets()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[var(--brand-accent-strong)] disabled:opacity-50 whitespace-nowrap"
            >
              {exportingPng ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5 text-[var(--brand-accent-strong)]" />
              )}
              <span>{isRtl ? 'تنزيل ورقة A4 (PNG)' : 'Download A4 PNG'}</span>
            </button>

            <button
              type="button"
              disabled={selectedBadges.length === 0 || generatingQrs}
              onClick={handleDownloadPrintableHtml}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[var(--brand-accent-strong)] disabled:opacity-50 whitespace-nowrap"
            >
              <FileCode2 className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
              <span>{isRtl ? 'تنزيل ملف طباعة (HTML)' : 'Download Printable Sheet'}</span>
            </button>

            <button
              type="button"
              disabled={selectedBadges.length === 0 || generatingQrs || printing}
              onClick={handlePrintBadges}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--brand-primary)] text-white text-xs font-bold hover:bg-[var(--brand-primary-hover)] disabled:opacity-50 whitespace-nowrap"
            >
              {printing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Printer className="w-4 h-4 text-[var(--brand-accent)]" />
              )}
              <span>
                {isRtl
                  ? `طباعة بطاقات QR (${selectedBadges.length})`
                  : `Print QR Badges (${selectedBadges.length})`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
