import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  CheckSquare,
  Copy,
  Download,
  FileCode2,
  Globe,
  Grid2x2,
  Grid3x3,
  IdCard,
  LayoutGrid,
  Loader2,
  Lock,
  Printer,
  QrCode,
  Scissors,
  Sparkles,
  Square,
  Users,
  X,
} from 'lucide-react';
import type { AppLanguage, LessonProject } from '../types/lesson';
import { buildPublicShareUrl } from '../services/publicUrlService';
import { toggleProjectShareLink } from '../services/projectService';
import { stripAdaptedTitleSuffix } from '../utils/officialPrepHelper';
import { OFFICIAL_APP_LOGO_SRC } from './AppBrandLogo';

export type BulkQrTargetTab =
  | 'interactive'
  | 'flashcards'
  | 'competition'
  | 'game'
  | 'reel'
  | 'plan';

export type BulkQrStyleId = 'navy' | 'classic' | 'emerald' | 'plum';
type SheetLayoutMode = 4 | 6 | 8 | 9;
type BadgeBatchMode = 'lesson' | 'roster';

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
    labelAr: 'نيلي تعليمي',
    labelEn: 'Royal Indigo',
    dark: '#312E81',
    light: '#FFFFFF',
    accent: '#6366F1',
    softBg: '#EEF2FF',
  },
];

interface ResolvedLessonBadge {
  project: LessonProject;
  cleanTitle: string;
  effectiveTarget: BulkQrTargetTab;
  targetLabelAr: string;
  targetLabelEn: string;
  url: string;
  isDemoPreview: boolean;
}

interface PrintableBadgeUnit extends ResolvedLessonBadge {
  badgeKey: string;
  studentName?: string;
  classLabel?: string;
  copyNumber?: number;
  copyTotal?: number;
}

export interface BulkQrBadgesModalProps {
  open: boolean;
  projects: LessonProject[];
  selectionMode?: 'selected' | 'all';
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

function hasFlashcards(proj: LessonProject): boolean {
  return Boolean(
    (proj.interactiveLesson?.flashcards?.length || 0) > 0 ||
      (proj.analysis?.concepts?.length || 0) > 0 ||
      proj.lessonPlan
  );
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
  if (preferred === 'flashcards' && !hasFlashcards(project)) return 'interactive';
  if (preferred === 'competition' && !hasCompetition(project)) return 'interactive';
  if (preferred === 'game' && !hasGame(project)) return 'interactive';
  if (preferred === 'reel' && !hasReel(project)) return 'interactive';
  return preferred;
}

function getTargetLabel(target: BulkQrTargetTab): { ar: string; en: string } {
  switch (target) {
    case 'flashcards':
      return { ar: 'بطاقات المراجعة السريعة', en: 'Quick Flashcards' };
    case 'competition':
      return { ar: 'المسابقة الإلكترونية', en: 'Competition' };
    case 'game':
      return { ar: 'اللعبة التعليمية', en: 'Educational Game' };
    case 'reel':
      return { ar: 'فيديو ريلز تربوي', en: 'Summary Reel' };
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

function parseStudentRoster(raw: string): string[] {
  return raw
    .split(/[\n\r,،;]+/g)
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0)
    .slice(0, 120);
}

function getGridDimensions(layout: SheetLayoutMode): { cols: number; rows: number } {
  switch (layout) {
    case 4:
      return { cols: 2, rows: 2 };
    case 8:
      return { cols: 2, rows: 4 };
    case 9:
      return { cols: 3, rows: 3 };
    case 6:
    default:
      return { cols: 2, rows: 3 };
  }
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

async function loadLogoAsDataUrl(src: string): Promise<string | null> {
  try {
    const resolved =
      typeof window !== 'undefined' ? new URL(src, window.location.origin).toString() : src;
    const response = await fetch(resolved);
    if (!response.ok) return null;
    const blob = await response.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

const MAX_LIVE_PREVIEW_BADGES = 24;

export const BulkQrBadgesModal: React.FC<BulkQrBadgesModalProps> = ({
  open,
  projects,
  selectionMode = 'all',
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
  const [batchMode, setBatchMode] = useState<BadgeBatchMode>('lesson');
  const [copiesPerLesson, setCopiesPerLesson] = useState<number>(1);
  const [studentRosterInput, setStudentRosterInput] = useState<string>('');
  const [classSectionLabel, setClassSectionLabel] = useState<string>('');
  const [showStudentFields, setShowStudentFields] = useState<boolean>(true);
  const [showOfficialLogo, setShowOfficialLogo] = useState<boolean>(true);
  const [showCutGuides, setShowCutGuides] = useState<boolean>(true);
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const [logoDataUrl, setLogoDataUrl] = useState<string | null>(null);
  const [generatingQrs, setGeneratingQrs] = useState(false);
  const [activatingAll, setActivatingAll] = useState(false);
  const [activatingSingleId, setActivatingSingleId] = useState<string | null>(null);
  const [activatingProgress, setActivatingProgress] = useState<{ done: number; total: number } | null>(
    null
  );
  const [exportingPng, setExportingPng] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [copiedUrlId, setCopiedUrlId] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Reset transient feedback when opening
  useEffect(() => {
    if (open) {
      setStyleId(initialStyleId);
      setStatusNote('');
      setErrorMsg('');
      setCopiedUrlId(null);
    }
  }, [open, initialStyleId]);

  // Preload official app logo as data URL for reliable iframe printing & A4 PNG export
  useEffect(() => {
    if (!open || logoDataUrl) return;
    let cancelled = false;
    void loadLogoAsDataUrl(OFFICIAL_APP_LOGO_SRC).then((data) => {
      if (!cancelled && data) setLogoDataUrl(data);
    });
    return () => {
      cancelled = true;
    };
  }, [open, logoDataUrl]);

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

  const resolvedBadges = useMemo<ResolvedLessonBadge[]>(() => {
    return activeProjects.map((project) => {
      const effectiveTarget = resolveTargetForProject(project, preferredTarget);
      const targetLabels = getTargetLabel(effectiveTarget);
      const isSharedLive = Boolean(project.isShared && project.shareToken && !isDemoSession);
      const url =
        isSharedLive && project.shareToken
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

  const selectedLessonBadges = useMemo(
    () => resolvedBadges.filter((item) => selectedIds[item.project.id] !== false),
    [resolvedBadges, selectedIds]
  );

  const parsedRosterNames = useMemo(
    () => parseStudentRoster(studentRosterInput),
    [studentRosterInput]
  );

  // Expanded printable badge units (per-lesson copies OR per-student roster personalization)
  const printableBadges = useMemo<PrintableBadgeUnit[]>(() => {
    const trimmedClass = classSectionLabel.trim();
    if (batchMode === 'roster' && parsedRosterNames.length > 0) {
      const units: PrintableBadgeUnit[] = [];
      for (const lesson of selectedLessonBadges) {
        parsedRosterNames.forEach((studentName, idx) => {
          units.push({
            ...lesson,
            badgeKey: `${lesson.project.id}__student_${idx}`,
            studentName,
            classLabel: trimmedClass || undefined,
          });
        });
      }
      return units;
    }

    const safeCopies = Math.max(1, Math.min(20, copiesPerLesson));
    const units: PrintableBadgeUnit[] = [];
    for (const lesson of selectedLessonBadges) {
      for (let c = 1; c <= safeCopies; c++) {
        units.push({
          ...lesson,
          badgeKey: `${lesson.project.id}__copy_${c}`,
          classLabel: trimmedClass || undefined,
          copyNumber: safeCopies > 1 ? c : undefined,
          copyTotal: safeCopies > 1 ? safeCopies : undefined,
        });
      }
    }
    return units;
  }, [batchMode, parsedRosterNames, selectedLessonBadges, copiesPerLesson, classSectionLabel]);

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
          width: 480,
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
    resolvedBadges.length > 0 && selectedLessonBadges.length === resolvedBadges.length;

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

  const handleActivateSingleLink = async (proj: LessonProject) => {
    if (isDemoSession || !allowPublicSharing || activatingAll || activatingSingleId) return;
    setActivatingSingleId(proj.id);
    setErrorMsg('');
    setStatusNote('');
    try {
      const token = await toggleProjectShareLink(proj, teacherDisplayName, true);
      const updated: LessonProject = {
        ...proj,
        isShared: true,
        shareToken: token || proj.shareToken,
      };
      onProjectUpdated(updated);
      setStatusNote(
        isRtl
          ? `تم تفعيل رابط الطلاب للدرس «${stripAdaptedTitleSuffix(proj.title) || proj.title}» وتوليد رمز QR.`
          : `Activated student link for "${stripAdaptedTitleSuffix(proj.title) || proj.title}" and generated QR.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isRtl
          ? 'تعذّر تفعيل رابط الدرس. يرجى المحاولة مرة أخرى.'
          : 'Could not activate lesson link. Please try again.'
      );
    } finally {
      setActivatingSingleId(null);
    }
  };

  const handleActivateAllLinks = async () => {
    if (isDemoSession || !allowPublicSharing || inactiveProjects.length === 0) return;
    setActivatingAll(true);
    setErrorMsg('');
    setStatusNote('');
    const total = inactiveProjects.length;
    setActivatingProgress({ done: 0, total });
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
        setActivatingProgress({ done: activatedCount, total });
      }
      setStatusNote(
        isRtl
          ? `تم تفعيل روابط الطلاب لـ ${activatedCount} درس بنجاح وأصبحت جميع بطاقات QR جاهزة للطباعة.`
          : `Activated student links for ${activatedCount} lesson(s). All QR badges are ready to print.`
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
      setActivatingProgress(null);
    }
  };

  const handleCopyLessonUrl = async (projectId: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrlId(projectId);
      window.setTimeout(() => {
        setCopiedUrlId((prev) => (prev === projectId ? null : prev));
      }, 1800);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleFillSampleRoster = () => {
    setStudentRosterInput(
      isRtl
        ? 'أحمد محمد العتيبي\nسارة خالد القحطاني\nعمر عبدالله الزهراني\nنورة فهد الدوسري\nيوسف عبدالرحمن الحربي\nمريم سعيد الغامدي'
        : 'Ahmad Al-Otaibi\nSara Al-Qahtani\nOmar Al-Zahrani\nNoura Al-Dosari\nYousef Al-Harbi\nMaryam Al-Ghamdi'
    );
  };

  const resolvedLogoForHtml =
    logoDataUrl ||
    (typeof window !== 'undefined'
      ? new URL(OFFICIAL_APP_LOGO_SRC, window.location.origin).toString()
      : OFFICIAL_APP_LOGO_SRC);

  const buildPrintableHtmlDocument = (includeToolbar: boolean): string => {
    const pages = chunkArray(printableBadges, badgesPerPage);
    const { cols, rows } = getGridDimensions(badgesPerPage);
    const qrBoxMm =
      badgesPerPage === 4 ? 50 : badgesPerPage === 6 ? 38 : badgesPerPage === 8 ? 29 : 28;
    const titleSizePt =
      badgesPerPage === 4 ? 13 : badgesPerPage === 6 ? 11 : badgesPerPage === 8 ? 9.5 : 9;
    const kickerSizePt =
      badgesPerPage === 4 ? 8.5 : badgesPerPage === 6 ? 7.5 : badgesPerPage === 8 ? 7 : 6.8;
    const metaSizePt =
      badgesPerPage === 4 ? 8.5 : badgesPerPage === 6 ? 7.5 : badgesPerPage === 8 ? 6.8 : 6.6;
    const footerIssuer =
      schoolName || teacherDisplayName || (isRtl ? 'المعلّم الذكي' : 'Smart Teacher AI');
    const scanPrompt = isRtl
      ? 'امسح الرمز بكاميرا هاتفك للدخول المباشر'
      : 'Scan with phone camera to join';
    const docTitle = isRtl
      ? `بطاقات رموز QR للطلاب (${printableBadges.length} بطاقة)`
      : `Student QR Code Badges (${printableBadges.length})`;

    const pagesHtml = pages
      .map((pageItems, pageIndex) => {
        const badgesHtml = pageItems
          .map((item) => {
            const qrSrc = qrMap[item.project.id] || '';
            const targetText = isRtl ? item.targetLabelAr : item.targetLabelEn;
            const subjectGrade = [item.project.subject, item.project.grade]
              .filter(Boolean)
              .join(' · ');

            const studentStripHtml = item.studentName
              ? `<div class="student-pill">
                   <span class="student-name">${escapeHtml(item.studentName)}</span>
                   ${
                     item.classLabel
                       ? `<span class="student-class">${escapeHtml(item.classLabel)}</span>`
                       : ''
                   }
                 </div>`
              : showStudentFields
              ? `<div class="student-writein">
                   <span>${escapeHtml(isRtl ? 'الطالب:' : 'Student:')}</span>
                   <span class="write-line"></span>
                   ${
                     item.classLabel
                       ? `<span class="student-class-tag">${escapeHtml(item.classLabel)}</span>`
                       : `<span>${escapeHtml(isRtl ? 'الصف:' : 'Class:')}</span><span class="write-line short"></span>`
                   }
                 </div>`
              : '';

            const logoHtml = showOfficialLogo
              ? `<img src="${resolvedLogoForHtml}" alt="Logo" class="badge-logo" />`
              : '';

            return `
              <article class="badge ${showCutGuides ? 'badge-cut' : ''}">
                <header class="badge-header ${showOfficialLogo ? 'with-logo' : ''}">
                  ${logoHtml}
                  <div class="badge-header-text">
                    <div class="badge-kicker">${escapeHtml(targetText)}</div>
                    <h2 class="badge-title">${escapeHtml(item.cleanTitle)}</h2>
                  </div>
                </header>
                <div class="badge-accent"></div>
                <div class="badge-body">
                  ${studentStripHtml}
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
                  <div class="badge-submeta">${escapeHtml(footerIssuer)}${
                    item.copyNumber && item.copyTotal
                      ? ` · #${item.copyNumber}/${item.copyTotal}`
                      : ''
                  }</div>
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
      margin: 9mm;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    body {
      margin: 0;
      padding: 0;
      font-family: "Tajawal", "Cairo", "IBM Plex Sans Arabic", "Segoe UI", Tahoma, Arial, sans-serif;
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
      width: 192mm;
      min-height: 277mm;
      margin: 10px auto;
      background: #FFFFFF;
      padding: 3.5mm;
      display: flex;
      flex-direction: column;
      box-shadow: 0 8px 30px rgba(15, 23, 42, 0.12);
    }
    .sheet-top-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 8pt;
      font-weight: 700;
      color: #64748B;
      padding-bottom: 2.5mm;
      margin-bottom: 2.5mm;
      border-bottom: 0.4mm solid #E2E8F0;
    }
    .badge-grid {
      flex: 1;
      display: grid;
      grid-template-columns: repeat(${cols}, minmax(0, 1fr));
      grid-template-rows: repeat(${rows}, minmax(0, 1fr));
      gap: 3.8mm;
    }
    .badge {
      border: 0.45mm solid #CBD5E1;
      border-radius: 3.2mm;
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
      padding: ${badgesPerPage >= 8 ? '2.2mm 2.8mm' : '2.8mm 3.4mm'};
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 2.4mm;
      text-align: center;
    }
    .badge-header.with-logo {
      justify-content: flex-start;
      text-align: start;
    }
    .badge-logo {
      width: ${badgesPerPage >= 8 ? '7.5mm' : '9.5mm'};
      height: ${badgesPerPage >= 8 ? '7.5mm' : '9.5mm'};
      border-radius: 1.8mm;
      object-fit: contain;
      background: #FFFFFF;
      padding: 0.5mm;
      flex-shrink: 0;
    }
    .badge-header-text {
      min-width: 0;
      flex: 1;
    }
    .badge-kicker {
      color: ${activeStyle.accent};
      font-size: ${kickerSizePt}pt;
      font-weight: 800;
      letter-spacing: 0.01em;
      margin-bottom: 0.6mm;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .badge-title {
      margin: 0;
      font-size: ${titleSizePt}pt;
      font-weight: 800;
      line-height: 1.28;
      color: #FFFFFF;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .badge-accent {
      height: 1mm;
      background: ${activeStyle.accent};
      width: 100%;
    }
    .badge-body {
      flex: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: ${badgesPerPage >= 8 ? '1.8mm 2.2mm 1.5mm' : '2.4mm 2.8mm 2mm'};
      gap: ${badgesPerPage >= 8 ? '1.2mm' : '1.8mm'};
    }
    .student-pill {
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 2mm;
      padding: 1.2mm 2.4mm;
      border-radius: 1.8mm;
      background: ${activeStyle.softBg};
      border: 0.35mm solid ${activeStyle.accent};
    }
    .student-name {
      font-size: ${badgesPerPage >= 8 ? '8pt' : '9.5pt'};
      font-weight: 800;
      color: ${activeStyle.dark};
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .student-class,
    .student-class-tag {
      font-size: ${badgesPerPage >= 8 ? '6.5pt' : '7.5pt'};
      font-weight: 700;
      color: #475569;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .student-writein {
      width: 100%;
      display: flex;
      align-items: center;
      gap: 1.5mm;
      font-size: ${badgesPerPage >= 8 ? '6.6pt' : '7.5pt'};
      font-weight: 700;
      color: #334155;
      padding: 0.8mm 1.5mm;
    }
    .write-line {
      flex: 1;
      border-bottom: 0.35mm dotted #94A3B8;
      min-width: 12mm;
      height: 3.2mm;
    }
    .write-line.short {
      flex: 0.45;
      min-width: 7mm;
    }
    .qr-frame {
      padding: 1.6mm;
      border: 0.35mm solid #E2E8F0;
      border-radius: 2.2mm;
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
      padding: ${badgesPerPage >= 8 ? '1.3mm 2.4mm' : '1.8mm 2.8mm'};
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
      font-size: ${Math.max(metaSizePt - 0.8, 6)}pt;
      color: #64748B;
      margin-top: 0.4mm;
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
        min-height: 277mm;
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
    if (printableBadges.length === 0) return;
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
          }, 950);
        }
      }, 360);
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
    if (printableBadges.length === 0) return;
    const html = buildPrintableHtmlDocument(true);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateTag = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `Student_QR_Badges_${printableBadges.length}_${dateTag}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    setStatusNote(
      isRtl
        ? `تم تنزيل ورقة بطاقات QR للطلاب الجاهزة للطباعة (${printableBadges.length} بطاقة).`
        : `Downloaded printable A4 student QR badges sheet (${printableBadges.length} badge${printableBadges.length === 1 ? '' : 's'}).`
    );
  };

  const handleDownloadPngSheets = async () => {
    if (printableBadges.length === 0) return;
    setExportingPng(true);
    setErrorMsg('');
    try {
      const pages = chunkArray(printableBadges, badgesPerPage);
      const { cols, rows } = getGridDimensions(badgesPerPage);
      // High-res A4 portrait at 200 DPI
      const W = 1654;
      const H = 2339;
      const marginX = 72;
      const topBarY = 56;
      const gridTop = 98;
      const gridBottom = H - 68;
      const gap = 32;
      const cardW = (W - marginX * 2 - gap * (cols - 1)) / cols;
      const cardH = (gridBottom - gridTop - gap * (rows - 1)) / rows;
      const footerIssuer =
        schoolName || teacherDisplayName || (isRtl ? 'المعلّم الذكي' : 'Smart Teacher AI');
      const scanPrompt = isRtl
        ? 'امسح بكاميرا هاتفك للدخول المباشر'
        : 'Scan with your phone camera';
      const dateTag = new Date().toISOString().slice(0, 10);

      let loadedLogoImg: HTMLImageElement | null = null;
      if (showOfficialLogo && resolvedLogoForHtml) {
        loadedLogoImg = await new Promise<HTMLImageElement | null>((resolve) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = () => resolve(null);
          img.src = resolvedLogoForHtml;
        });
      }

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
        ctx.font = 'bold 23px "Tajawal", "Cairo", sans-serif';
        ctx.textAlign = isRtl ? 'right' : 'left';
        const headerLabel = isRtl
          ? `بطاقات رموز QR للطلاب · ${footerIssuer}`
          : `Student QR Code Badges · ${footerIssuer}`;
        ctx.fillText(headerLabel, isRtl ? W - marginX : marginX, topBarY);

        ctx.textAlign = isRtl ? 'left' : 'right';
        const pageLabel = isRtl
          ? `صفحة ${pageIdx + 1} من ${pages.length}`
          : `Page ${pageIdx + 1} of ${pages.length}`;
        ctx.fillText(pageLabel, isRtl ? marginX : W - marginX, topBarY);

        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(marginX, 74);
        ctx.lineTo(W - marginX, 74);
        ctx.stroke();

        for (let i = 0; i < pageItems.length; i++) {
          const item = pageItems[i];
          const col = i % cols;
          const row = Math.floor(i / cols);
          const visualCol = isRtl ? cols - 1 - col : col;
          const x = marginX + visualCol * (cardW + gap);
          const y = gridTop + row * (cardH + gap);
          const compact = badgesPerPage >= 8;

          ctx.save();
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(x, y, cardW, cardH);

          // Header band
          const headerH = badgesPerPage === 4 ? 176 : badgesPerPage === 6 ? 144 : 114;
          ctx.fillStyle = activeStyle.dark;
          ctx.fillRect(x, y, cardW, headerH);

          // Accent stripe
          ctx.fillStyle = activeStyle.accent;
          ctx.fillRect(x, y + headerH, cardW, 7);

          // Optional logo inside header
          const logoSize = compact ? 56 : 74;
          if (loadedLogoImg) {
            const logoX = isRtl ? x + cardW - logoSize - 20 : x + 20;
            const logoY = y + (headerH - logoSize) / 2;
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(logoX - 4, logoY - 4, logoSize + 8, logoSize + 8);
            ctx.drawImage(loadedLogoImg, logoX, logoY, logoSize, logoSize);
          }

          // Header text
          ctx.direction = isRtl ? 'rtl' : 'ltr';
          const textAreaWidth = loadedLogoImg ? cardW - logoSize - 68 : cardW - 44;
          const textCenterX = loadedLogoImg
            ? isRtl
              ? x + (cardW - logoSize - 28) / 2
              : x + logoSize + 28 + (cardW - logoSize - 28) / 2
            : x + cardW / 2;

          ctx.textAlign = 'center';
          ctx.fillStyle = activeStyle.accent;
          const kickerFontSize = compact ? 16 : badgesPerPage === 6 ? 20 : 23;
          ctx.font = `bold ${kickerFontSize}px "Tajawal", "Cairo", sans-serif`;
          ctx.fillText(
            isRtl ? item.targetLabelAr : item.targetLabelEn,
            textCenterX,
            y + (compact ? 32 : badgesPerPage === 6 ? 40 : 44)
          );

          ctx.fillStyle = '#FFFFFF';
          const titleFontSize = compact ? 20 : badgesPerPage === 6 ? 26 : 32;
          ctx.font = `bold ${titleFontSize}px "Tajawal", "Cairo", sans-serif`;
          const titleLines = wrapCanvasText(ctx, item.cleanTitle, textAreaWidth, 2);
          const titleStartY = y + (compact ? 64 : badgesPerPage === 6 ? 82 : 98);
          const lineStep = compact ? 26 : badgesPerPage === 6 ? 34 : 40;
          titleLines.forEach((line, lIdx) => {
            ctx.fillText(line, textCenterX, titleStartY + lIdx * lineStep);
          });

          const footerH = compact ? 74 : 96;
          const bodyTop = y + headerH + 7;
          const bodyH = cardH - headerH - 7 - footerH;

          // Student name ribbon or write-in line
          let studentStripH = 0;
          if (item.studentName || showStudentFields) {
            studentStripH = compact ? 42 : 52;
            const stripY = bodyTop + 12;
            const stripW = cardW - 36;
            const stripX = x + 18;
            if (item.studentName) {
              ctx.fillStyle = activeStyle.softBg;
              ctx.fillRect(stripX, stripY, stripW, studentStripH);
              ctx.strokeStyle = activeStyle.accent;
              ctx.lineWidth = 2;
              ctx.strokeRect(stripX, stripY, stripW, studentStripH);
              ctx.fillStyle = activeStyle.dark;
              ctx.font = `bold ${compact ? 18 : 22}px "Tajawal", "Cairo", sans-serif`;
              ctx.textAlign = 'center';
              const label = item.classLabel
                ? `${item.studentName} · ${item.classLabel}`
                : item.studentName;
              const clipped = wrapCanvasText(ctx, label, stripW - 24, 1)[0] || item.studentName;
              ctx.fillText(clipped, x + cardW / 2, stripY + (compact ? 28 : 34));
            } else {
              ctx.fillStyle = '#334155';
              ctx.font = `bold ${compact ? 15 : 18}px "Tajawal", "Cairo", sans-serif`;
              ctx.textAlign = isRtl ? 'right' : 'left';
              const promptTxt = item.classLabel
                ? isRtl
                  ? `الطالب: ________________  (${item.classLabel})`
                  : `Student: ________________  (${item.classLabel})`
                : isRtl
                ? 'الطالب: ________________   الصف: _______'
                : 'Student: _______________  Class: ______';
              ctx.fillText(
                promptTxt,
                isRtl ? stripX + stripW - 4 : stripX + 4,
                stripY + (compact ? 26 : 32)
              );
            }
          }

          // QR Code
          const qrAreaTop = bodyTop + (studentStripH > 0 ? studentStripH + 18 : 14);
          const qrAreaH = bodyTop + bodyH - qrAreaTop - 36;
          const qrSize = Math.max(120, Math.min(cardW - 88, qrAreaH - 18));
          const qrX = x + (cardW - qrSize) / 2;
          const qrY = qrAreaTop + Math.max(4, (qrAreaH - qrSize) / 2);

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
            ctx.strokeRect(qrX - 10, qrY - 10, qrSize + 20, qrSize + 20);
            ctx.drawImage(img, qrX, qrY, qrSize, qrSize);
          }

          // Scan prompt
          ctx.fillStyle = '#334155';
          ctx.textAlign = 'center';
          ctx.font = `bold ${compact ? 14 : 18}px "Tajawal", "Cairo", sans-serif`;
          ctx.fillText(scanPrompt, x + cardW / 2, qrY + qrSize + (compact ? 26 : 32));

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
          ctx.font = `bold ${compact ? 15 : 19}px "Tajawal", "Cairo", sans-serif`;
          const metaLine = wrapCanvasText(ctx, subjectGrade || footerIssuer, cardW - 36, 1)[0] || '';
          ctx.fillText(metaLine, x + cardW / 2, footerY + (compact ? 30 : 38));

          ctx.fillStyle = '#64748B';
          ctx.font = `600 ${compact ? 13 : 16}px "Tajawal", "Cairo", sans-serif`;
          const subText =
            item.copyNumber && item.copyTotal
              ? `${footerIssuer} · #${item.copyNumber}/${item.copyTotal}`
              : footerIssuer;
          const subLine = wrapCanvasText(ctx, subText, cardW - 36, 1)[0] || '';
          ctx.fillText(subLine, x + cardW / 2, footerY + (compact ? 56 : 70));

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
        a.download = `Student_QR_Badges_A4${pageSuffix}_${dateTag}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);

        if (pages.length > 1 && pageIdx < pages.length - 1) {
          await new Promise((r) => window.setTimeout(r, 180));
        }
      }

      setStatusNote(
        isRtl
          ? `تم تنزيل ${pages.length} صورة A4 عالية الدقة لبطاقات QR للطلاب.`
          : `Downloaded ${pages.length} high-resolution A4 student QR badge sheet image(s).`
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

  const pageCount = Math.max(1, Math.ceil(printableBadges.length / badgesPerPage));
  const previewBadges = printableBadges.slice(0, MAX_LIVE_PREVIEW_BADGES);
  const hiddenPreviewCount = Math.max(0, printableBadges.length - previewBadges.length);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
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
            <div className="flex flex-wrap items-center gap-2">
              <QrCode className="w-5 h-5 text-[#C6A253] shrink-0" />
              <h2 id="bulk-qr-badges-title" className="text-base sm:text-lg font-extrabold">
                {selectionMode === 'selected'
                  ? isRtl
                    ? `استوديو بطاقات QR للطلاب — الدروس المحددة (${projects.length})`
                    : `Student QR Code Badges — Selected Lessons (${projects.length})`
                  : isRtl
                  ? 'استوديو بطاقات QR الجماعية للطلاب'
                  : 'Batch Student QR Code Badges Studio'}
              </h2>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              {isRtl
                ? 'ولّد واطبع بطاقات طلابية منظمة برموز QR وخطوط القص للدروس المحددة دفعة واحدة — مع إمكانية التخصيص بأسماء الطلاب أو النسخ الصفية.'
                : 'Batch generate and print student QR code badges with cut guides for your selected lessons — with optional student roster personalization or classroom copy sets.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isRtl ? 'إغلاق' : 'Close'}
            className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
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
                className="px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white font-bold text-[11px] hover:bg-slate-800 whitespace-nowrap cursor-pointer"
              >
                {isRtl ? 'تسجيل الدخول' : 'Sign In'}
              </button>
            </div>
          )}

          {/* Selected Private Lessons Activation Banner (ensures selected lessons are never silently dropped) */}
          {!isDemoSession && allowPublicSharing && inactiveProjects.length > 0 && (
            <div className="p-4 rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/25 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <Lock className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <p className="text-xs font-extrabold text-[#0B1F3A] dark:text-amber-100">
                      {isRtl
                        ? `${inactiveProjects.length} من الدروس ${selectionMode === 'selected' ? 'المحددة' : 'المتاحة'} لم يُفعّل رابط الطلاب لها بعد`
                        : `${inactiveProjects.length} ${selectionMode === 'selected' ? 'selected ' : ''}lesson(s) do not have active student QR links yet`}
                    </p>
                    <p className="text-[11px] text-slate-600 dark:text-amber-200/80">
                      {isRtl
                        ? 'فعّل روابط الطلاب بنقرة واحدة لتوليد رموز QR الحية وإدراجها فورًا في ورقة الطباعة.'
                        : 'Activate student links in one click to generate live QR codes and include them immediately in your print sheet.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={activatingAll || Boolean(activatingSingleId)}
                  onClick={() => void handleActivateAllLinks()}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0B1F3A] hover:bg-[#132E52] text-white text-xs font-extrabold disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
                >
                  {activatingAll ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D8BA75]" />
                  ) : (
                    <Globe className="w-3.5 h-3.5 text-[#D8BA75]" />
                  )}
                  <span>
                    {activatingAll && activatingProgress
                      ? isRtl
                        ? `جارٍ التفعيل (${activatingProgress.done}/${activatingProgress.total})...`
                        : `Activating (${activatingProgress.done}/${activatingProgress.total})...`
                      : isRtl
                      ? `تفعيل روابط الكل (${inactiveProjects.length}) وتوليد QR`
                      : `Activate All (${inactiveProjects.length}) & Generate QR`}
                  </span>
                </button>
              </div>

              {/* Per-lesson activation strip for private selected lessons */}
              <div className="flex flex-wrap gap-2 pt-1">
                {inactiveProjects.slice(0, 8).map((proj) => {
                  const busyThis = activatingSingleId === proj.id;
                  return (
                    <div
                      key={proj.id}
                      className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-200/80 dark:border-amber-800/60 text-[11px]"
                    >
                      <span className="font-bold text-[#0B1F3A] dark:text-slate-100 max-w-[180px] truncate">
                        {stripAdaptedTitleSuffix(proj.title) || proj.title}
                      </span>
                      <button
                        type="button"
                        disabled={activatingAll || Boolean(activatingSingleId)}
                        onClick={() => void handleActivateSingleLink(proj)}
                        className="px-2 py-0.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[10px] disabled:opacity-50 cursor-pointer"
                      >
                        {busyThis
                          ? isRtl
                            ? '...'
                            : '...'
                          : isRtl
                          ? 'تفعيل'
                          : 'Activate'}
                      </button>
                    </div>
                  );
                })}
                {inactiveProjects.length > 8 && (
                  <span className="text-[11px] font-semibold text-slate-500 self-center">
                    {isRtl
                      ? `+${inactiveProjects.length - 8} دروس أخرى`
                      : `+${inactiveProjects.length - 8} more`}
                  </span>
                )}
              </div>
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
                    ? 'لا توجد بطاقات QR مفعّلة جاهزة للعرض بعد'
                    : 'No Active QR Badges Ready Yet'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {projects.length === 0
                    ? isRtl
                      ? 'حدد درسًا واحدًا أو أكثر من مكتبة الدروس لتوليد وطباعة بطاقات QR للطلاب.'
                      : 'Select one or more lessons from your library to generate and print student QR badges.'
                    : isRtl
                    ? 'اضغط على زر «تفعيل روابط الكل» أعلاه لتوليد رموز QR الحية لجميع الدروس المحددة فورًا.'
                    : 'Click "Activate All & Generate QR" above to instantly enable live student QR codes for your selected lessons.'}
                </p>
              </div>
            </div>
          ) : (
            <>
              {/* Batch Generation Mode Switcher (Lesson Badges vs. Student Roster Badges) */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F7F9FC] dark:bg-slate-950/60 p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="inline-flex items-center p-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => setBatchMode('lesson')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold transition-colors cursor-pointer ${
                        batchMode === 'lesson'
                          ? 'bg-[var(--brand-primary)] text-white'
                          : 'text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white'
                      }`}
                    >
                      <IdCard className="w-3.5 h-3.5" />
                      <span>{isRtl ? 'بطاقات الدروس المحددة' : 'Lesson Badges'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setBatchMode('roster')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold transition-colors cursor-pointer ${
                        batchMode === 'roster'
                          ? 'bg-[var(--brand-primary)] text-white'
                          : 'text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white'
                      }`}
                    >
                      <Users className="w-3.5 h-3.5" />
                      <span>{isRtl ? 'تخصيص بأسماء الطلاب' : 'Student Roster Badges'}</span>
                    </button>
                  </div>

                  {/* Quick Badge Feature Toggles */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowOfficialLogo((v) => !v)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${
                        showOfficialLogo
                          ? 'border-[var(--brand-accent-strong)] bg-[var(--brand-accent-soft)]/60 dark:bg-amber-950/30 text-[#0B1F3A] dark:text-amber-200'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <Check className={`w-3 h-3 ${showOfficialLogo ? 'opacity-100' : 'opacity-30'}`} />
                      <span>{isRtl ? 'الشعار الرسمي' : 'App Logo'}</span>
                    </button>

                    {batchMode === 'lesson' && (
                      <button
                        type="button"
                        onClick={() => setShowStudentFields((v) => !v)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${
                          showStudentFields
                            ? 'border-[var(--brand-accent-strong)] bg-[var(--brand-accent-soft)]/60 dark:bg-amber-950/30 text-[#0B1F3A] dark:text-amber-200'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        <IdCard className="w-3 h-3" />
                        <span>{isRtl ? 'خانة اسم الطالب' : 'Student Name Line'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setShowCutGuides((v) => !v)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${
                        showCutGuides
                          ? 'border-[var(--brand-accent-strong)] bg-[var(--brand-accent-soft)]/60 dark:bg-amber-950/30 text-[#0B1F3A] dark:text-amber-200'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <Scissors className="w-3 h-3" />
                      <span>{isRtl ? 'خطوط القص' : 'Cut Guides'}</span>
                    </button>
                  </div>
                </div>

                {/* Primary Controls Grid */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
                  {/* Scan Destination */}
                  <div className="lg:col-span-4 space-y-1.5">
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                      {isRtl ? 'وجهة المسح للطلاب' : 'Student Scan Destination'}
                    </label>
                    <select
                      value={preferredTarget}
                      onChange={(e) => setPreferredTarget(e.target.value as BulkQrTargetTab)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[var(--brand-primary)]"
                    >
                      <option value="interactive">
                        {isRtl ? 'الدرس التفاعلي (الافتراضي)' : 'Interactive Lesson (Default)'}
                      </option>
                      <option value="flashcards">
                        {isRtl
                          ? 'بطاقات المراجعة السريعة (مع بديل تلقائي)'
                          : 'Quick Flashcards (auto-fallback)'}
                      </option>
                      <option value="competition">
                        {isRtl
                          ? 'المسابقة الإلكترونية (مع بديل تلقائي)'
                          : 'Competition (auto-fallback)'}
                      </option>
                      <option value="game">
                        {isRtl
                          ? 'اللعبة التعليمية (مع بديل تلقائي)'
                          : 'Educational Game (auto-fallback)'}
                      </option>
                      <option value="reel">
                        {isRtl
                          ? 'فيديو ريلز تربوي (مع بديل تلقائي)'
                          : 'Summary Reel (auto-fallback)'}
                      </option>
                      <option value="plan">
                        {isRtl ? 'ملخص وخطة الدرس' : 'Lesson Outline'}
                      </option>
                    </select>
                  </div>

                  {/* A4 Layout Density */}
                  <div className="lg:col-span-5 space-y-1.5">
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                      {isRtl ? 'توزيع البطاقات في ورقة A4' : 'A4 Sheet Badge Density'}
                    </label>
                    <div className="grid grid-cols-4 gap-1.5">
                      {(
                        [
                          { value: 4 as SheetLayoutMode, labelAr: '4 / ورقة', labelEn: '4 / pg', icon: Grid2x2 },
                          { value: 6 as SheetLayoutMode, labelAr: '6 / ورقة', labelEn: '6 / pg', icon: LayoutGrid },
                          { value: 8 as SheetLayoutMode, labelAr: '8 / ورقة', labelEn: '8 / pg', icon: IdCard },
                          { value: 9 as SheetLayoutMode, labelAr: '9 / ورقة', labelEn: '9 / pg', icon: Grid3x3 },
                        ]
                      ).map((opt) => {
                        const Icon = opt.icon;
                        const active = badgesPerPage === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => setBadgesPerPage(opt.value)}
                            className={`inline-flex items-center justify-center gap-1 px-2 py-2 rounded-lg border text-[11px] font-bold transition-colors whitespace-nowrap cursor-pointer ${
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

                  {/* Theme & Copies/Class */}
                  <div className="lg:col-span-3 space-y-1.5">
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                      {isRtl ? 'لون تصميم البطاقات' : 'Badge Accent Style'}
                    </label>
                    <div className="flex items-center gap-1.5">
                      {STYLE_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => setStyleId(preset.id)}
                          title={isRtl ? preset.labelAr : preset.labelEn}
                          className={`flex-1 inline-flex items-center justify-center gap-1 px-2 py-2 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${
                            styleId === preset.id
                              ? 'border-[var(--brand-primary)] bg-white dark:bg-slate-800 ring-1 ring-[var(--brand-primary)]'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900'
                          }`}
                        >
                          <span
                            className="w-3.5 h-3.5 rounded-xs shrink-0"
                            style={{ backgroundColor: preset.dark }}
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Mode-specific Controls: Copies per Lesson OR Student Roster Personalization */}
                {batchMode === 'lesson' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                    <div className="space-y-1">
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                        {isRtl ? 'عدد النسخ المطبوعة لكل درس' : 'Copies Per Selected Lesson'}
                      </label>
                      <div className="flex items-center gap-1.5">
                        {[1, 2, 4, 6].map((n) => (
                          <button
                            key={n}
                            type="button"
                            onClick={() => setCopiesPerLesson(n)}
                            className={`px-3 py-1.5 rounded-lg border text-xs font-extrabold font-mono-num transition-colors cursor-pointer ${
                              copiesPerLesson === n
                                ? 'bg-[var(--brand-primary)] border-[var(--brand-primary)] text-white'
                                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-slate-300'
                            }`}
                          >
                            {n}×
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                        {isRtl ? 'الصف أو الشعبة (اختياري)' : 'Class / Section Label (Optional)'}
                      </label>
                      <input
                        type="text"
                        value={classSectionLabel}
                        onChange={(e) => setClassSectionLabel(e.target.value)}
                        placeholder={isRtl ? 'مثال: الصف السابع - الشعبة أ' : 'e.g. Grade 7 - Section A'}
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[var(--brand-primary)]"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                    <div className="lg:col-span-8 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                          {isRtl
                            ? `أسماء الطلاب (اسم في كل سطر — تم التعرف على ${parsedRosterNames.length} طالب)`
                            : `Student Roster (one name per line — ${parsedRosterNames.length} detected)`}
                        </label>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={handleFillSampleRoster}
                            className="text-[11px] font-bold text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)] hover:underline cursor-pointer"
                          >
                            {isRtl ? 'إدراج أسماء تجريبية' : 'Load sample names'}
                          </button>
                          {studentRosterInput.trim() && (
                            <button
                              type="button"
                              onClick={() => setStudentRosterInput('')}
                              className="text-[11px] font-semibold text-slate-400 hover:text-rose-500 cursor-pointer"
                            >
                              {isRtl ? 'مسح' : 'Clear'}
                            </button>
                          )}
                        </div>
                      </div>
                      <textarea
                        rows={3}
                        value={studentRosterInput}
                        onChange={(e) => setStudentRosterInput(e.target.value)}
                        placeholder={
                          isRtl
                            ? 'اكتب أو الصق أسماء طلاب الفصل (اسم واحد في كل سطر) لتوليد بطاقة QR شخصية باسم كل طالب...'
                            : 'Paste or type student names (one per line) to generate a personalized QR badge for every student...'
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[var(--brand-primary)] resize-y"
                      />
                    </div>
                    <div className="lg:col-span-4 space-y-1.5">
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                        {isRtl ? 'اسم الفصل / الشعبة (اختياري)' : 'Class / Section (Optional)'}
                      </label>
                      <input
                        type="text"
                        value={classSectionLabel}
                        onChange={(e) => setClassSectionLabel(e.target.value)}
                        placeholder={isRtl ? 'مثال: الصف الثامن - ب' : 'e.g. Grade 8 - B'}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[var(--brand-primary)]"
                      />
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                        {parsedRosterNames.length > 0
                          ? isRtl
                            ? `سيتم توليد ${printableBadges.length} بطاقة شخصية (${parsedRosterNames.length} طالب × ${selectedLessonBadges.length} درس).`
                            : `Will generate ${printableBadges.length} personalized badge(s) (${parsedRosterNames.length} students × ${selectedLessonBadges.length} lesson(s)).`
                          : isRtl
                          ? 'عند ترك القائمة فارغة، ستُطبع بطاقات الدروس بمساحة فارغة لكتابة اسم الطالب.'
                          : 'Leave empty to print lesson badges with a blank student name line.'}
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* Included Lessons Filter & Summary Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={handleToggleAll}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:text-[var(--brand-accent-strong)] transition-colors cursor-pointer"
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
                        ? 'تحديد جميع الدروس الجاهزة'
                        : 'Select All Ready Lessons'}
                    </span>
                  </button>

                  <span className="text-xs text-slate-500 dark:text-slate-400 font-semibold font-mono-num">
                    {isRtl
                      ? `${selectedLessonBadges.length} درس · ${printableBadges.length} بطاقة جاهزة · ${pageCount} صفحة A4`
                      : `${selectedLessonBadges.length} lesson(s) · ${printableBadges.length} badge(s) · ${pageCount} A4 page${pageCount === 1 ? '' : 's'}`}
                  </span>
                </div>

                {/* Compact lesson inclusion chips when in roster/copies mode */}
                {(batchMode === 'roster' || copiesPerLesson > 1) && resolvedBadges.length > 1 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {resolvedBadges.map((item) => {
                      const checked = selectedIds[item.project.id] !== false;
                      return (
                        <button
                          key={item.project.id}
                          type="button"
                          onClick={() => handleToggleSingle(item.project.id)}
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-bold transition-colors cursor-pointer ${
                            checked
                              ? 'border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500'
                          }`}
                        >
                          <span className="max-w-[140px] truncate">{item.cleanTitle}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Live Student QR Badges Preview Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {(batchMode === 'lesson' && copiesPerLesson === 1
                  ? resolvedBadges.map((item) => ({
                      ...item,
                      badgeKey: item.project.id,
                      classLabel: classSectionLabel.trim() || undefined,
                      studentName: undefined as string | undefined,
                      copyNumber: undefined as number | undefined,
                      copyTotal: undefined as number | undefined,
                    }))
                  : previewBadges
                ).map((item) => {
                  const isLessonToggleable = batchMode === 'lesson' && copiesPerLesson === 1;
                  const isSelected = selectedIds[item.project.id] !== false;
                  const qrSrc = qrMap[item.project.id];
                  const subjectGrade = [item.project.subject, item.project.grade]
                    .filter(Boolean)
                    .join(' · ');
                  const isCopied = copiedUrlId === item.project.id;

                  return (
                    <div
                      key={item.badgeKey}
                      onClick={() => {
                        if (isLessonToggleable) handleToggleSingle(item.project.id);
                      }}
                      role={isLessonToggleable ? 'checkbox' : undefined}
                      aria-checked={isLessonToggleable ? isSelected : undefined}
                      tabIndex={isLessonToggleable ? 0 : undefined}
                      onKeyDown={(e) => {
                        if (isLessonToggleable && (e.key === ' ' || e.key === 'Enter')) {
                          e.preventDefault();
                          handleToggleSingle(item.project.id);
                        }
                      }}
                      className={`group relative rounded-xl overflow-hidden bg-white dark:bg-slate-950 transition-all select-none ${
                        isLessonToggleable ? 'cursor-pointer' : ''
                      } ${showCutGuides ? 'border-2 border-dashed' : 'border'} ${
                        isSelected
                          ? 'border-[var(--brand-primary)] dark:border-[var(--brand-accent)] shadow-xs'
                          : 'border-slate-200 dark:border-slate-800 opacity-50 hover:opacity-80'
                      }`}
                    >
                      {/* Selection Checkmark Indicator */}
                      {isLessonToggleable && (
                        <span
                          className={`absolute top-2.5 end-2.5 z-10 w-5 h-5 rounded-md flex items-center justify-center transition-colors ${
                            isSelected
                              ? 'bg-emerald-500 text-white shadow-xs'
                              : 'bg-white/20 text-white/70 border border-white/40'
                          }`}
                        >
                          {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                        </span>
                      )}

                      {/* Badge Header */}
                      <div
                        className={`px-3.5 py-3 flex items-center gap-2.5 ${
                          isLessonToggleable ? 'pe-9' : ''
                        }`}
                        style={{ backgroundColor: activeStyle.dark }}
                      >
                        {showOfficialLogo && (
                          <img
                            src={OFFICIAL_APP_LOGO_SRC}
                            alt=""
                            className="w-9 h-9 rounded-lg bg-white p-0.5 object-contain shrink-0"
                          />
                        )}
                        <div className={`min-w-0 flex-1 ${showOfficialLogo ? 'text-start' : 'text-center'}`}>
                          <p
                            className="text-[10px] font-extrabold tracking-wide truncate"
                            style={{ color: activeStyle.accent }}
                          >
                            {isRtl ? item.targetLabelAr : item.targetLabelEn}
                          </p>
                          <h3 className="text-xs font-extrabold text-white line-clamp-2 mt-0.5 leading-snug">
                            {item.cleanTitle}
                          </h3>
                        </div>
                      </div>

                      {/* Gold/Accent Divider */}
                      <div className="h-1 w-full" style={{ backgroundColor: activeStyle.accent }} />

                      {/* QR Body + Student Identity Field */}
                      <div className="p-3.5 flex flex-col items-center gap-2.5 bg-white">
                        {item.studentName ? (
                          <div
                            className="w-full px-2.5 py-1.5 rounded-lg border flex items-center justify-between gap-2"
                            style={{
                              backgroundColor: activeStyle.softBg,
                              borderColor: activeStyle.accent,
                            }}
                          >
                            <span
                              className="text-xs font-extrabold truncate"
                              style={{ color: activeStyle.dark }}
                            >
                              {item.studentName}
                            </span>
                            {item.classLabel && (
                              <span className="text-[10px] font-bold text-slate-600 shrink-0">
                                {item.classLabel}
                              </span>
                            )}
                          </div>
                        ) : showStudentFields ? (
                          <div className="w-full px-2 py-1 flex items-center gap-1.5 text-[10px] font-bold text-slate-600">
                            <span className="shrink-0">{isRtl ? 'الطالب:' : 'Student:'}</span>
                            <span className="flex-1 border-b border-dotted border-slate-400 h-3" />
                            {item.classLabel ? (
                              <span className="text-slate-500 shrink-0">{item.classLabel}</span>
                            ) : (
                              <>
                                <span className="shrink-0">{isRtl ? 'الصف:' : 'Class:'}</span>
                                <span className="w-10 border-b border-dotted border-slate-400 h-3" />
                              </>
                            )}
                          </div>
                        ) : null}

                        <div className="w-32 h-32 rounded-lg border border-slate-200 p-2 bg-white flex items-center justify-center">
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

                      {/* Footer Meta + Quick Copy Link */}
                      <div className="px-3 py-2 bg-slate-50 dark:bg-slate-900 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                        <div className="min-w-0 text-start">
                          <p className="text-[11px] font-bold text-[#0B1F3A] dark:text-slate-100 truncate">
                            {subjectGrade || teacherDisplayName}
                          </p>
                          <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                            {schoolName || teacherDisplayName}
                            {item.copyNumber && item.copyTotal
                              ? ` · #${item.copyNumber}/${item.copyTotal}`
                              : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleCopyLessonUrl(item.project.id, item.url);
                          }}
                          className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-500 hover:text-[#0B1F3A] dark:hover:text-white shrink-0 cursor-pointer"
                          title={isRtl ? 'نسخ رابط الطالب المباشر' : 'Copy direct student link'}
                        >
                          {isCopied ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {hiddenPreviewCount > 0 && (
                <p className="text-xs font-semibold text-center text-slate-500 dark:text-slate-400 py-1">
                  {isRtl
                    ? `يُعرض أول ${MAX_LIVE_PREVIEW_BADGES} بطاقة للمعاينة السريعة — وستُطبع جميع البطاقات (${printableBadges.length} بطاقة على ${pageCount} صفحات A4) بالكامل.`
                    : `Showing first ${MAX_LIVE_PREVIEW_BADGES} badges in live preview — all ${printableBadges.length} badges across ${pageCount} A4 page(s) will print and export.`}
                </p>
              )}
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
            className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white cursor-pointer"
          >
            {isRtl ? 'إغلاق' : 'Close'}
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={printableBadges.length === 0 || generatingQrs || exportingPng}
              onClick={() => void handleDownloadPngSheets()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[var(--brand-accent-strong)] disabled:opacity-50 whitespace-nowrap cursor-pointer"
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
              disabled={printableBadges.length === 0 || generatingQrs}
              onClick={handleDownloadPrintableHtml}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[var(--brand-accent-strong)] disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              <FileCode2 className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
              <span>{isRtl ? 'تنزيل ملف طباعة (HTML)' : 'Download Printable Sheet'}</span>
            </button>

            <button
              type="button"
              disabled={printableBadges.length === 0 || generatingQrs || printing}
              onClick={handlePrintBadges}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--brand-primary)] text-white text-xs font-extrabold hover:bg-[var(--brand-primary-hover)] disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              {printing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Printer className="w-4 h-4 text-[var(--brand-accent)]" />
              )}
              <span>
                {isRtl
                  ? `طباعة بطاقات الطلاب (${printableBadges.length})`
                  : `Print Student Badges (${printableBadges.length})`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
