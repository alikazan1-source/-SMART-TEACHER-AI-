import fs from 'node:fs';
import path from 'node:path';
import PptxGenJS from 'pptxgenjs';
import { Resvg } from '@resvg/resvg-js';
import {
  enforcePresentationPedagogicalRules,
  isYoungLearnersLesson,
} from '../src/services/presentationRules';
import {
  buildContextualIllustrationSvg,
  enrichDeckWithVisualsAndCharts,
  normalizeSlideChartData,
  sanitizeIllustrationSvg,
} from '../src/services/slideVisualGenerator';
import {
  buildTemplateBackgroundSvg,
  getTemplateVisualProfile,
} from '../src/services/slideTemplateThemes';
import {
  renderLibraryIconSvg,
  renderLibraryIllustrationSvg,
} from '../src/data/slideVisualLibrary';
import type { DesignConfig, LessonProject, PresentationSlide, SlideChartData } from '../src/types/lesson';
import { DEFAULT_DESIGN_CONFIG } from '../src/data/templates';
import { fetchSafeExternalImageAsBase64 } from './slideMediaService';
import {
  addAccentQuoteCard,
  addSlideTimelineRibbon,
  autoSplitDenseSlides,
  choreographSlideLayouts,
  computeAdaptiveArabicFontSize,
  injectSectionDividerSlides,
  renderMultiColumnSlideBody,
  renderNativeBloomLadderSlide,
  renderNativeCauseEffectSlide,
  renderNativeComparisonVsSlide,
  renderNativeEvidencePillarsSlide,
  renderNativeKpiCardsSlide,
  renderNativePedagogicalArcSlide,
  renderNativeProcessStepsSlide,
  renderQuoteSpotlightSlideBody,
  renderSectionDividerSlide,
  renderTimelineInfographicSlideBody,
  resolveActiveTimelinePhaseIndex,
  resolveLessonTimelinePhases,
  resolveSlideQuoteCard,
  type PptxThemePalette,
} from './pptxEnhancements';
import { injectPptxTransitions } from './pptxXmlPostProcessor';

const OFFICIAL_ORG_LINE_1 = 'جمعية التعليم الديني الإسلامي';
const OFFICIAL_ORG_LINE_2 = 'دائرة التربية الدينية في بيروت';
const OFFICIAL_ORG_FULL = `${OFFICIAL_ORG_LINE_1} – ${OFFICIAL_ORG_LINE_2}`;
const OFFICIAL_LOGO_RELATIVE_PATH =
  'public/assets/aistudio/56936286_2652204891518005_9007905922890072064_n_38ee3e9e.png';

let cachedOfficialLogoPptxData: string | null | undefined;

function getOfficialLogoPptxData(): string | null {
  if (cachedOfficialLogoPptxData !== undefined) return cachedOfficialLogoPptxData;
  try {
    const absPath = path.resolve(process.cwd(), OFFICIAL_LOGO_RELATIVE_PATH);
    if (!fs.existsSync(absPath)) {
      cachedOfficialLogoPptxData = null;
      return null;
    }
    const buf = fs.readFileSync(absPath);
    cachedOfficialLogoPptxData = `image/png;base64,${buf.toString('base64')}`;
    return cachedOfficialLogoPptxData;
  } catch {
    cachedOfficialLogoPptxData = null;
    return null;
  }
}

/**
 * Normalizes a user-uploaded DataURL (e.g. school logo) for PptxGenJS without altering,
 * re-encoding, or mutating the image bytes in any way.
 */
function normalizeUploadedLogoForPptx(dataUrl?: string | null): string | null {
  const clean = (dataUrl || '').trim();
  if (!clean) return null;
  const match = clean.match(/^data:(image\/(?:png|jpeg|jpg|webp|gif);base64,.+)$/i);
  if (match) return match[1];
  if (/^image\/(?:png|jpeg|jpg|webp|gif);base64,/i.test(clean)) return clean;
  return null;
}

function stripHash(hex: string, fallback: string): string {
  const clean = (hex || fallback).replace('#', '').trim();
  return /^[0-9A-Fa-f]{6}$/.test(clean) ? clean : fallback;
}

function getFontSizeScale(size: DesignConfig['fontSize']): { title: number; subtitle: number; body: number } {
  if (size === 'large') return { title: 29, subtitle: 15, body: 16.5 };
  if (size === 'compact') return { title: 22.5, subtitle: 12.5, body: 13 };
  return { title: 25, subtitle: 14, body: 14.5 };
}

function isAnswerFeedbackSlide(s: PresentationSlide): boolean {
  return (
    s.layout === 'answer_feedback' ||
    s.slideRole === 'answer_feedback' ||
    s.slideRole === 'closing_answer'
  );
}

function getSlideRoleBadge(s: PresentationSlide, isRtl: boolean): { label: string; bg: string; fg: string } | null {
  if (s.slideRole === 'closing_answer') {
    return {
      label: isRtl ? 'الإجابة النموذجية والتعزيز الإيجابي' : 'Model Answer & Reinforcement',
      bg: '0F766E',
      fg: 'FFFFFF',
    };
  }
  if (isAnswerFeedbackSlide(s)) {
    return {
      label: isRtl ? 'الإجابة النموذجية والتغذية الراجعة' : 'Model Answer & Feedback',
      bg: '0F766E',
      fg: 'FFFFFF',
    };
  }
  if (s.layout === 'warmup' || s.slideRole === 'warmup') {
    return {
      label: isRtl ? 'التهيئة الحافزة والمدخل المشوّق' : 'Engaging Warm-Up',
      bg: 'C6A253',
      fg: '0B1F3A',
    };
  }
  if (s.layout === 'objectives' || s.slideRole === 'objectives') {
    return {
      label: isRtl ? 'مخرجات التعلم المتدرجة' : 'Learning Objectives',
      bg: '0B1F3A',
      fg: 'F5E3B3',
    };
  }
  if (s.slideRole === 'closing_question' || s.layout === 'assessment') {
    return {
      label: isRtl ? 'الربط بالحياة والتقويم الختامي' : 'Closing Reflection',
      bg: '9A6B16',
      fg: 'FFFFFF',
    };
  }
  if (s.layout === 'activity' || s.slideRole === 'inquiry_activity') {
    return {
      label: isRtl ? 'استقصاء ونشاط صفي تفاعلي' : 'Inquiry & Classroom Activity',
      bg: 'C6A253',
      fg: '0B1F3A',
    };
  }
  if (s.layout === 'quiz') {
    return {
      label: isRtl ? 'سؤال تفكير ونقاش' : 'Thinking Check',
      bg: 'C6A253',
      fg: '0B1F3A',
    };
  }
  if (s.layout === 'summary' || s.slideRole === 'summary') {
    return {
      label: isRtl ? 'خلاصة الدرس والمفاهيم' : 'Lesson Summary',
      bg: '0B1F3A',
      fg: 'FFFFFF',
    };
  }
  if (s.layout === 'timeline_infographic') {
    return {
      label: isRtl ? 'المخطط الزمني للحصة' : 'Lesson Timeline',
      bg: '0F766E',
      fg: 'FFFFFF',
    };
  }
  if (s.layout === 'quote_spotlight') {
    return {
      label: isRtl ? 'اقتباس وشاهد محوري' : 'Accent Quote Spotlight',
      bg: 'C6A253',
      fg: '0B1F3A',
    };
  }
  if (s.layout === 'multi_column') {
    return {
      label: isRtl ? 'محاور متعددة الأعمدة' : 'Multi-Column Breakdown',
      bg: '0B1F3A',
      fg: 'F5E3B3',
    };
  }
  if (s.layout === 'pedagogical_arc') {
    return {
      label: isRtl ? 'مسار التسلسل التربوي' : 'Pedagogical Sequence Arc',
      bg: '0B4F5C',
      fg: 'FFFFFF',
    };
  }
  if (s.layout === 'evidence_pillars') {
    return {
      label: isRtl ? 'الأركان والشواهد الأساسية' : 'Evidence & Pillars',
      bg: '14532D',
      fg: 'F5E3B3',
    };
  }
  if (s.layout === 'cause_effect') {
    return {
      label: isRtl ? 'مخطط السبب والأثر' : 'Cause & Effect Flow',
      bg: '0F766E',
      fg: 'FFFFFF',
    };
  }
  return null;
}

function buildCombinedSpeakerNotes(s: PresentationSlide, isRtl: boolean): string {
  const sections: string[] = [];
  const metaLines: string[] = [];
  if (s.keyIdea?.trim()) {
    metaLines.push(
      isRtl ? `• الفكرة الواحدة للشريحة: ${s.keyIdea.trim()}` : `• Single Core Idea: ${s.keyIdea.trim()}`
    );
  }
  if (s.teachingStrategy?.trim()) {
    metaLines.push(
      isRtl ? `• استراتيجية التدريس: ${s.teachingStrategy.trim()}` : `• Teaching Strategy: ${s.teachingStrategy.trim()}`
    );
  }
  if (s.homeworkTask?.trim()) {
    metaLines.push(
      isRtl ? `• التكليف البسيط: ${s.homeworkTask.trim()}` : `• Simple Homework Task: ${s.homeworkTask.trim()}`
    );
  }
  if (metaLines.length > 0) {
    sections.push(
      (isRtl ? '[التخطيط التربوي للشريحة]\n' : '[Pedagogical Plan]\n') + metaLines.join('\n')
    );
  }
  if (s.speakerNotes?.trim()) {
    sections.push(
      isRtl ? `ملاحظات المعلم:\n${s.speakerNotes.trim()}` : `Teacher Notes:\n${s.speakerNotes.trim()}`
    );
  }
  if (s.visualDirection) {
    const vd = s.visualDirection;
    const vdLines = isRtl
      ? [
          '[التوجيه البصري]',
          `• التخطيط البصري (Layout): ${vd.layoutSuggestion}`,
          `• الوسائط المقترحة (صور/رسوم): ${vd.mediaDescription}`,
          `• Image Prompt (EN): ${vd.imagePrompt}`,
          `• التمييز اللوني (Color Coding): ${vd.colorCoding}`,
        ]
      : [
          '[Visual Direction]',
          `• Layout: ${vd.layoutSuggestion}`,
          `• Suggested Media: ${vd.mediaDescription}`,
          `• Image Prompt: ${vd.imagePrompt}`,
          `• Color Coding: ${vd.colorCoding}`,
        ];
    sections.push(vdLines.join('\n'));
  } else if (s.visualSuggestion?.trim()) {
    sections.push(
      isRtl ? `[التوجيه البصري]\n${s.visualSuggestion.trim()}` : `[Visual Direction]\n${s.visualSuggestion.trim()}`
    );
  }
  return sections.join('\n\n');
}

/**
 * Rasterizes an SVG string into a crisp high-DPI PNG data string suitable for PptxGenJS addImage / slide.background.
 */
function svgToPptxPngData(rawSvg: string, width = 900): string | null {
  const clean = sanitizeIllustrationSvg(rawSvg);
  if (!clean) return null;
  try {
    const resvg = new Resvg(clean, {
      fitTo: { mode: 'width', value: width },
    });
    const pngBuffer = resvg.render().asPng();
    return `image/png;base64,${Buffer.from(pngBuffer).toString('base64')}`;
  } catch {
    return null;
  }
}

/**
 * Resolves the best PNG/JPEG image payload for a slide:
 * 1) Teacher-uploaded custom photo/diagram (imageDataUrl)
 * 2) External title-matched real photo (imageUrl) downloaded via SSRF-safe fetcher
 * 3) Selected curated SVG Library editorial illustration dynamically tinted to active DesignConfig
 * 4) AI-crafted or contextual editorial SVG illustration rasterized to crisp 2x PNG
 */
async function resolveSlideImageDataAsync(
  slide: PresentationSlide,
  subject: string,
  design: DesignConfig
): Promise<string | null> {
  if (slide.imageDataUrl && /^data:image\/(png|jpeg|jpg|gif);base64,/i.test(slide.imageDataUrl)) {
    return slide.imageDataUrl.replace(/^data:/i, '');
  }
  if (slide.imageUrl && /^https:\/\//i.test(slide.imageUrl)) {
    const fetched = await fetchSafeExternalImageAsBase64(slide.imageUrl);
    if (fetched?.dataUrl) {
      return fetched.dataUrl.replace(/^data:/i, '');
    }
  }
  const isAnswer = isAnswerFeedbackSlide(slide);
  if (slide.visualAssetId) {
    const libSvg = renderLibraryIllustrationSvg(slide.visualAssetId, design, isAnswer);
    if (libSvg) {
      const rendered = svgToPptxPngData(libSvg, 960);
      if (rendered) return rendered;
    }
  }
  if (slide.illustrationSvg) {
    const rendered = svgToPptxPngData(slide.illustrationSvg, 960);
    if (rendered) return rendered;
  }
  const fallbackSvg = buildContextualIllustrationSvg(slide, subject, design);
  return svgToPptxPngData(fallbackSvg, 960);
}

/**
 * Resolves and rasterizes the slide's external Iconify icon (customIconSvg) or built-in SVG icon emblem
 * tinted to the active lesson's DesignConfig palette for crisp PowerPoint header placement.
 */
function resolveSlideIconData(
  slide: PresentationSlide,
  design: DesignConfig
): string | null {
  const isAnswer = isAnswerFeedbackSlide(slide);
  const themeColor = isAnswer ? '#0F766E' : `#${stripHash(design.primaryColor, '0B1F3A')}`;

  if (slide.customIconSvg) {
    const tinted = slide.customIconSvg.replace(/currentColor/gi, themeColor);
    const rendered = svgToPptxPngData(tinted, 240);
    if (rendered) return rendered;
  }

  if (!slide.iconId) return null;
  const iconSvg = renderLibraryIconSvg(slide.iconId, design, isAnswer);
  if (!iconSvg) return null;
  return svgToPptxPngData(iconSvg, 240);
}

/**
 * Renders a crisp framed illustration card onto a PowerPoint slide.
 */
function addFramedIllustration(
  pptx: PptxGenJS,
  slide: PptxGenJS.Slide,
  imgData: string,
  box: { x: number; y: number; w: number; h: number },
  borderColor: string,
  caption?: string,
  opts?: { fontFace: string; textColor: string; isRtl: boolean; isDarkBg?: boolean }
): void {
  slide.addShape(pptx.ShapeType.roundRect, {
    x: box.x,
    y: box.y,
    w: box.w,
    h: box.h,
    rectRadius: 0.12,
    fill: { color: opts?.isDarkBg ? '122A4B' : 'FFFFFF' },
    line: { color: borderColor, width: 1.4 },
    shadow: {
      type: 'outer',
      color: '0B1F3A',
      blur: 8,
      offset: 3,
      angle: 45,
      opacity: 0.14,
    },
  });

  // Subtle top accent framing strip inside image card
  slide.addShape(pptx.ShapeType.rect, {
    x: box.x + 0.16,
    y: box.y + 0.05,
    w: Math.max(0.4, box.w - 0.32),
    h: 0.05,
    fill: { color: borderColor },
    line: { color: borderColor },
  });

  const pad = 0.12;
  const captionH = caption?.trim() ? 0.36 : 0;
  const imgH = Math.max(0.8, box.h - pad * 2 - captionH - 0.04);

  slide.addImage({
    data: imgData,
    x: box.x + pad,
    y: box.y + pad + 0.04,
    w: box.w - pad * 2,
    h: imgH,
    sizing: { type: 'contain', w: box.w - pad * 2, h: imgH },
  });

  if (caption?.trim() && opts) {
    slide.addText(caption.trim().slice(0, 72), {
      x: box.x + 0.12,
      y: box.y + box.h - captionH - 0.02,
      w: box.w - 0.24,
      h: captionH,
      fontFace: opts.fontFace,
      fontSize: 9.5,
      color: opts.isDarkBg ? 'D6DFEC' : opts.textColor,
      align: 'center',
      valign: 'middle',
      rtlMode: opts.isRtl,
    });
  }
}

/**
 * Renders a 100% native, editable PowerPoint chart (Bar, Pie, Doughnut, or Line)
 * inside a clean framed card so teachers can edit values directly inside PowerPoint.
 */
function addNativeChartPanel(
  pptx: PptxGenJS,
  slide: PptxGenJS.Slide,
  chartData: SlideChartData,
  box: { x: number; y: number; w: number; h: number },
  palette: { primary: string; accent: string; emerald: string; textCol: string; borderColor: string },
  fontFace: string
): void {
  slide.addShape(pptx.ShapeType.roundRect, {
    x: box.x,
    y: box.y,
    w: box.w,
    h: box.h,
    rectRadius: 0.1,
    fill: { color: 'FFFFFF' },
    line: { color: palette.borderColor, width: 1.25 },
  });

  const chartSeries = [
    {
      name: chartData.seriesName || 'القيمة',
      labels: chartData.labels,
      values: chartData.values,
    },
  ];

  const chartColors = [palette.primary, palette.accent, palette.emerald, '2563EB', 'D97706', '475569'];

  const chartMap: Record<SlideChartData['type'], PptxGenJS.CHART_NAME> = {
    bar: pptx.ChartType.bar,
    pie: pptx.ChartType.pie,
    doughnut: pptx.ChartType.doughnut,
    line: pptx.ChartType.line,
  };

  const chartType = chartMap[chartData.type] || pptx.ChartType.bar;
  const isCircular = chartData.type === 'pie' || chartData.type === 'doughnut';

  const baseOpts: PptxGenJS.IChartOpts = {
    x: box.x + 0.14,
    y: box.y + 0.12,
    w: box.w - 0.28,
    h: box.h - 0.24,
    chartColors: isCircular ? chartColors.slice(0, chartData.labels.length) : [palette.primary, palette.accent],
    showTitle: true,
    title: chartData.title,
    titleFontFace: fontFace,
    titleFontSize: 12.5,
    titleColor: palette.primary,
    showValue: !isCircular,
    showPercent: isCircular,
    dataLabelFontFace: fontFace,
    dataLabelFontSize: 10,
    dataLabelColor: isCircular ? 'FFFFFF' : palette.textCol,
    showLegend: isCircular,
    legendPos: 'b',
    legendFontFace: fontFace,
    legendFontSize: 9.5,
    legendColor: palette.textCol,
    chartArea: { fill: { color: 'FFFFFF' }, border: { pt: 0, color: 'FFFFFF' } },
  };

  if (chartData.type === 'bar') {
    baseOpts.barDir = 'col';
    baseOpts.barGrouping = 'clustered';
    baseOpts.catAxisLabelFontFace = fontFace;
    baseOpts.catAxisLabelFontSize = 9.5;
    baseOpts.catAxisLabelColor = palette.textCol;
    baseOpts.valAxisLabelFontFace = 'Calibri';
    baseOpts.valAxisLabelFontSize = 9;
    baseOpts.valAxisLabelColor = '64748B';
    baseOpts.valGridLine = { color: 'E2E8F0', size: 0.7 };
    baseOpts.catGridLine = { style: 'none' };
  } else if (chartData.type === 'line') {
    baseOpts.lineSize = 3;
    baseOpts.lineSmooth = true;
    baseOpts.lineDataSymbol = 'circle';
    baseOpts.lineDataSymbolSize = 7;
    baseOpts.catAxisLabelFontFace = fontFace;
    baseOpts.catAxisLabelFontSize = 9.5;
    baseOpts.catAxisLabelColor = palette.textCol;
    baseOpts.valAxisLabelFontFace = 'Calibri';
    baseOpts.valAxisLabelFontSize = 9;
    baseOpts.valAxisLabelColor = '64748B';
    baseOpts.valGridLine = { color: 'E2E8F0', size: 0.7 };
  } else if (chartData.type === 'doughnut') {
    baseOpts.holeSize = 50;
  }

  slide.addChart(chartType, chartSeries, baseOpts);
}

/**
 * Builds a genuine, native, fully editable 16:9 PowerPoint (.pptx) presentation
 * using PptxGenJS with full Arabic RTL support, double-slide visual distinction,
 * embedded high-DPI PNG illustrations inspired by each slide's content,
 * native editable PowerPoint charts (Bar/Pie/Doughnut/Line), decorative Quranic/Hadith
 * framing, and embedded [التوجيه البصري] presenter notes.
 */
export async function buildEditablePptxBuffer(project: LessonProject): Promise<Buffer> {
  const pptx = new PptxGenJS();
  const isRtl = project.language !== 'en';
  const design: DesignConfig = {
    ...DEFAULT_DESIGN_CONFIG,
    ...(project.designConfig || {}),
  };

  const primary = stripHash(design.primaryColor, '0B1F3A');
  const accent = stripHash(design.accentColor, 'C6A253');
  const bg = stripHash(design.backgroundColor, 'FFFFFF');
  const textCol = stripHash(design.textColor, '13243A');
  const emerald = '0F766E';
  const emeraldSurface = 'ECFDF5';
  const emeraldBorder = '34D399';
  const citationSurface = 'FDF9EF';
  const mutedText = '5A6B82';
  const softSurface = bg.toUpperCase() === 'FFFFFF' ? 'F4F6FA' : 'F1EFE8';
  const fontFace = design.fontFamily === 'Plus Jakarta Sans' ? 'Calibri' : design.fontFamily || 'Cairo';
  const isKidsAudience =
    isYoungLearnersLesson(project.grade, project.stage) ||
    project.presentation?.pedagogicalPlan?.audienceMode === 'kids_lively' ||
    design.visualTone === 'youthful';
  const baseFontScale = getFontSizeScale(design.fontSize);
  const fontScale =
    isKidsAudience && design.fontSize === 'standard'
      ? { title: 27, subtitle: 15, body: 15.8 }
      : baseFontScale;
  const kidsStepAccents = ['4338CA', 'EA580C', '0D9488', 'D97706'];

  const customSchoolTitle = design.schoolNameOverride?.trim() || OFFICIAL_ORG_LINE_1;
  const customTeacherLine = design.teacherNameOverride?.trim()
    ? `${isRtl ? 'إعداد المعلم: ' : 'Prepared by: '}${design.teacherNameOverride.trim()}`
    : OFFICIAL_ORG_LINE_2;
  const institutionalFullLabel = design.schoolNameOverride?.trim()
    ? [design.schoolNameOverride.trim(), design.teacherNameOverride?.trim()].filter(Boolean).join(' – ')
    : OFFICIAL_ORG_FULL;

  pptx.layout = 'LAYOUT_WIDE'; // 13.333 x 7.5 inches (16:9)
  pptx.rtlMode = isRtl;
  pptx.author = design.teacherNameOverride?.trim() || OFFICIAL_ORG_FULL;
  pptx.company = customSchoolTitle;
  pptx.subject = project.subject;
  pptx.title = project.title;

  const customLogoData = normalizeUploadedLogoForPptx(design.schoolLogoDataUrl);
  const officialLogoData = customLogoData || getOfficialLogoPptxData();

  const rawSlides: PresentationSlide[] = project.presentation?.slides || [];
  const enforcedSlides: PresentationSlide[] =
    rawSlides.length > 0
      ? enforcePresentationPedagogicalRules(rawSlides, {
          title: project.title,
          subject: project.subject,
          grade: project.grade,
          stage: project.stage,
          language: project.language,
        }).slides
      : [];

  // Smart Deck Pipeline: Auto-Split Dense Slides -> Visual/Chart Enrichment -> Layout Choreography -> Optional Section Dividers
  const splitSlides =
    design.autoSplitDenseSlides !== false ? autoSplitDenseSlides(enforcedSlides, isRtl) : enforcedSlides;
  const enrichedSlides: PresentationSlide[] = enrichDeckWithVisualsAndCharts(
    splitSlides,
    {
      title: project.title,
      subject: project.subject,
      language: project.language,
    },
    design
  );
  const choreographedSlides =
    design.autoChoreographLayouts !== false ? choreographSlideLayouts(enrichedSlides) : enrichedSlides;
  const slides: PresentationSlide[] =
    design.includeSectionDividers === true
      ? injectSectionDividerSlides(choreographedSlides, isRtl)
      : choreographedSlides;

  const totalSlides = slides.length || 1;
  const textAlign: 'right' | 'left' = isRtl ? 'right' : 'left';

  // Pre-rasterize active decorative template backgrounds once per export for crisp PowerPoint themes
  const templateProfile = getTemplateVisualProfile(design);
  const coverThemeSvg = buildTemplateBackgroundSvg(design, true, isRtl);
  const contentThemeSvg = buildTemplateBackgroundSvg(design, false, isRtl);
  const coverThemePng = coverThemeSvg ? svgToPptxPngData(coverThemeSvg, 1280) : null;
  const contentThemePng = contentThemeSvg ? svgToPptxPngData(contentThemeSvg, 1280) : null;
  const lightCover = templateProfile.isLightCover;
  const darkContent = templateProfile.isDarkContent;
  const contentTextCol = darkContent ? 'F1F5F9' : textCol;
  const contentMutedText = darkContent ? '94A3B8' : mutedText;
  const contentCardSurface = darkContent ? '13203A' : softSurface;
  const contentCardBorder = darkContent ? '243656' : 'DCE3EE';
  const contentDividerCol = darkContent ? '243656' : 'E2E8F0';
  const lessonTimelinePhases = resolveLessonTimelinePhases(project, isRtl);
  const themePalette: PptxThemePalette = {
    primary,
    accent,
    emerald,
    bg,
    textCol,
    contentTextCol,
    contentMutedText,
    contentCardSurface,
    contentCardBorder,
    softSurface,
    citationSurface,
    darkContent,
    isKidsAudience,
    kidsStepAccents,
  };

  // Define True Reusable PowerPoint Slide Masters (1-click theme/branding editing in PowerPoint)
  pptx.defineSlideMaster({
    title: 'SMART_COVER_MASTER',
    background: coverThemePng ? { data: coverThemePng } : { color: lightCover ? bg : primary },
    objects: [],
  });

  pptx.defineSlideMaster({
    title: 'SMART_CONTENT_MASTER',
    background: contentThemePng ? { data: contentThemePng } : { color: bg },
    objects: [
      {
        rect: {
          x: 0,
          y: 0,
          w: 13.333,
          h: 0.1,
          fill: { color: primary },
        },
      },
      {
        line: {
          x: 0.75,
          y: 6.82,
          w: 11.83,
          h: 0,
          line: { color: contentDividerCol, width: 0.8 },
        },
      },
    ],
  });

  pptx.defineSlideMaster({
    title: 'SMART_DIVIDER_MASTER',
    background: { color: primary },
    objects: [
      {
        rect: {
          x: isRtl ? 12.65 : 0.45,
          y: 0.75,
          w: 0.22,
          h: 5.95,
          fill: { color: accent },
        },
      },
    ],
  });

  // Pre-resolve all slide visuals (including external real photos) in parallel for fast PPTX export
  const preResolvedSlideImages = await Promise.all(
    slides.map((s) => resolveSlideImageDataAsync(s, project.subject, design))
  );

  let sectionDividerCounter = 0;

  for (let i = 0; i < slides.length; i++) {
    const s = slides[i];
    const isCover = s.layout === 'cover' || i === 0;
    const isDivider = s.layout === 'section_divider';
    const masterName = isCover
      ? 'SMART_COVER_MASTER'
      : isDivider
      ? 'SMART_DIVIDER_MASTER'
      : 'SMART_CONTENT_MASTER';
    const slide = pptx.addSlide({ masterName });

    const combinedNotes = buildCombinedSpeakerNotes(s, isRtl);
    if (combinedNotes) {
      slide.addNotes(combinedNotes);
    }

    if (isDivider) {
      sectionDividerCounter += 1;
      renderSectionDividerSlide(pptx, slide, s, sectionDividerCounter, themePalette, {
        fontFace,
        isRtl,
        schoolLabel: institutionalFullLabel,
      });
      continue;
    }

    const slideImgData = preResolvedSlideImages[i];
    const validChart = normalizeSlideChartData(s.chartData);

    // 1. Cover Slide — Supports both classic dark Navy/Emerald covers AND light Cream/White ornamental templates
    if (s.layout === 'cover' || i === 0) {
      if (coverThemePng) {
        slide.background = { data: coverThemePng };
      } else {
        slide.background = { color: lightCover ? bg : primary };
      }

      if (!coverThemePng) {
        slide.addShape(pptx.ShapeType.rect, {
          x: isRtl ? 12.6 : 0.45,
          y: 0.9,
          w: 0.12,
          h: 5.5,
          fill: { color: accent },
          line: { color: accent },
        });
      }

      const coverTitleColor = lightCover ? primary : 'FFFFFF';
      const coverSubColor = lightCover ? textCol : 'D6DFEC';
      const coverFooterColor = lightCover ? mutedText : 'D1DFEE';

      // Official Institutional Header Strip (Logo + Association & Beirut Religious Education Dept.)
      const logoBoxX = isRtl ? 11.48 : 0.85;
      const logoBoxY = 0.34;
      const logoBoxSize = 0.88;
      if (officialLogoData) {
        if (!lightCover) {
          slide.addShape(pptx.ShapeType.roundRect, {
            x: logoBoxX - 0.04,
            y: logoBoxY - 0.04,
            w: logoBoxSize + 0.08,
            h: logoBoxSize + 0.08,
            rectRadius: 0.12,
            fill: { color: 'FFFFFF' },
            line: { color: accent, width: 1 },
          });
        }
        slide.addImage({
          data: officialLogoData,
          x: logoBoxX,
          y: logoBoxY,
          w: logoBoxSize,
          h: logoBoxSize,
          sizing: { type: 'contain', w: logoBoxSize, h: logoBoxSize },
        });
      }

      const orgTextX = isRtl ? 4.1 : officialLogoData ? 1.9 : 0.85;
      const orgTextW = officialLogoData ? 7.2 : 11.5;
      slide.addText(
        [
          {
            text: `${customSchoolTitle}\n`,
            options: {
              fontFace,
              fontSize: 15,
              bold: true,
              color: lightCover ? '14532D' : 'FFFFFF',
            },
          },
          {
            text: customTeacherLine,
            options: {
              fontFace,
              fontSize: 12.5,
              bold: true,
              color: lightCover ? '1E3A2A' : accent,
            },
          },
        ],
        {
          x: orgTextX,
          y: 0.38,
          w: orgTextW,
          h: 0.82,
          align: textAlign,
          valign: 'middle',
          rtlMode: true,
        }
      );

      slide.addShape(pptx.ShapeType.line, {
        x: 0.85,
        y: 1.34,
        w: 11.55,
        h: 0,
        line: { color: accent, width: 0.9 },
      });

      const hasCoverVisual = Boolean(slideImgData);
      const isCenteredCover = templateProfile.coverVariant === 'centered_ceremonial';
      const isFloatingCardCover = templateProfile.coverVariant === 'floating_card';
      const planStrategy =
        project.presentation?.pedagogicalPlan?.teachingStrategy || project.teachingStyle || '';
      const metaLine = [
        project.subject,
        project.grade,
        project.semester,
        planStrategy ? (isRtl ? `الاستراتيجية: ${planStrategy}` : `Strategy: ${planStrategy}`) : '',
        s.pageRef ? (isRtl ? `الكتاب المدرسي: ${s.pageRef}` : `Textbook: ${s.pageRef}`) : '',
      ]
        .filter(Boolean)
        .join('  ·  ');

      if (isCenteredCover) {
        // Ceremonial Centered Cover Architecture (Islamic Emerald Arch & Crimson Monograph)
        slide.addText(metaLine || project.subject, {
          x: 1.2,
          y: 1.95,
          w: 10.93,
          h: 0.48,
          fontFace,
          fontSize: 15,
          color: accent,
          bold: true,
          align: 'center',
          rtlMode: isRtl,
        });

        slide.addText(s.title || project.title, {
          x: 1.1,
          y: 2.55,
          w: 11.13,
          h: 1.95,
          fontFace,
          fontSize: 39,
          color: coverTitleColor,
          bold: true,
          align: 'center',
          valign: 'middle',
          rtlMode: isRtl,
        });

        slide.addShape(pptx.ShapeType.line, {
          x: 4.9,
          y: 4.65,
          w: 3.53,
          h: 0,
          line: { color: accent, width: 2.2 },
        });

        if (s.subtitle) {
          slide.addText(s.subtitle, {
            x: 1.4,
            y: 4.82,
            w: 10.53,
            h: 0.9,
            fontFace,
            fontSize: 17,
            color: coverSubColor,
            align: 'center',
            rtlMode: isRtl,
          });
        }
      } else {
        if (isFloatingCardCover) {
          // Modern Elevated Card Cover (Mint Infographic, Botanical Sage, Vibrant Youth)
          slide.addShape(pptx.ShapeType.roundRect, {
            x: 0.72,
            y: 1.52,
            w: 11.88,
            h: 4.35,
            rectRadius: 0.16,
            fill: { color: 'FFFFFF' },
            line: { color: 'DCE3EE', width: 1.2 },
          });
        }

        const coverTextX = hasCoverVisual ? (isRtl ? 5.55 : 1.0) : 1.05;
        const coverTextW = hasCoverVisual ? 6.65 : 11.1;

        if (slideImgData) {
          addFramedIllustration(
            pptx,
            slide,
            slideImgData,
            {
              x: isRtl ? 0.95 : 8.0,
              y: 1.78,
              w: 4.25,
              h: 3.65,
            },
            accent,
            s.illustrationCaption || undefined,
            {
              fontFace,
              textColor: lightCover ? mutedText : 'D6DFEC',
              isRtl,
              isDarkBg: !lightCover,
            }
          );
        }

        slide.addText(metaLine || project.subject, {
          x: coverTextX,
          y: 1.75,
          w: coverTextW,
          h: 0.45,
          fontFace,
          fontSize: 14,
          color: accent,
          bold: true,
          align: textAlign,
          rtlMode: isRtl,
        });

        slide.addText(s.title || project.title, {
          x: coverTextX,
          y: 2.28,
          w: coverTextW,
          h: 1.95,
          fontFace,
          fontSize: hasCoverVisual ? 33 : 38,
          color: isFloatingCardCover ? primary : coverTitleColor,
          bold: true,
          align: textAlign,
          valign: 'middle',
          rtlMode: isRtl,
        });

        if (s.subtitle) {
          slide.addText(s.subtitle, {
            x: coverTextX,
            y: 4.35,
            w: coverTextW,
            h: 0.9,
            fontFace,
            fontSize: 16.5,
            color: isFloatingCardCover ? mutedText : coverSubColor,
            align: textAlign,
            rtlMode: isRtl,
          });
        }
      }

      // Structured Lesson Timeline Roadmap Preview on Cover Slide
      if (design.includeSlideTimelineRibbon !== false && lessonTimelinePhases.length >= 2 && !isFloatingCardCover) {
        const covPhases = lessonTimelinePhases.slice(0, 5);
        const covCount = covPhases.length;
        const covGap = 0.14;
        const covW = (11.55 - covGap * (covCount - 1)) / covCount;
        const covY = 5.64;
        const covH = 0.4;
        covPhases.forEach((ph, pIdx) => {
          const vIdx = isRtl ? covCount - 1 - pIdx : pIdx;
          const px = 0.85 + vIdx * (covW + covGap);
          slide.addShape(pptx.ShapeType.roundRect, {
            x: px,
            y: covY,
            w: covW,
            h: covH,
            rectRadius: 0.08,
            fill: { color: lightCover ? 'FFFFFF' : '152E52' },
            line: { color: accent, width: 0.9 },
          });
          slide.addText(
            `${pIdx + 1}. ${ph.label.slice(0, 18)} (${ph.minutes}${isRtl ? 'د' : 'm'})`,
            {
              x: px + 0.08,
              y: covY + 0.03,
              w: covW - 0.16,
              h: covH - 0.06,
              fontFace,
              fontSize: 9.2,
              bold: true,
              color: lightCover ? primary : 'F8FAFC',
              align: 'center',
              valign: 'middle',
              rtlMode: isRtl,
            }
          );
        });
      }

      slide.addShape(pptx.ShapeType.line, {
        x: 0.85,
        y: 6.18,
        w: 11.55,
        h: 0,
        line: { color: accent, width: 1.2 },
      });

      const footerCover = isRtl
        ? `${institutionalFullLabel}  ·  مدة الحصة: ${project.durationMinutes} دقيقة`
        : `${institutionalFullLabel}  ·  Duration: ${project.durationMinutes} min`;
      slide.addText(footerCover, {
        x: 0.85,
        y: 6.32,
        w: 11.55,
        h: 0.42,
        fontFace,
        fontSize: 11.5,
        color: coverFooterColor,
        align: textAlign,
        rtlMode: isRtl,
      });
      continue;
    }

    const isAnswerSlide = isAnswerFeedbackSlide(s);
    const headerBarColor = isAnswerSlide ? emerald : primary;
    const roleBadge = getSlideRoleBadge(s, isRtl);

    // Standard Content Slide Chrome (applies decorative template background when active)
    if (contentThemePng && !isAnswerSlide) {
      slide.background = { data: contentThemePng };
    } else {
      slide.background = { color: isAnswerSlide ? 'F7FCFA' : bg };
    }

    // Top thin color-coded header bar (shown on answer slides or templates without custom chrome)
    if (!contentThemePng || isAnswerSlide) {
      slide.addShape(pptx.ShapeType.rect, {
        x: 0,
        y: 0,
        w: 13.333,
        h: 0.14,
        fill: { color: headerBarColor },
        line: { color: headerBarColor },
      });
    }

    // Pedagogical role badge
    if (roleBadge) {
      slide.addShape(pptx.ShapeType.roundRect, {
        x: isRtl ? 0.75 : 8.75,
        y: 0.36,
        w: 3.8,
        h: 0.42,
        rectRadius: 0.08,
        fill: { color: roleBadge.bg },
        line: { color: roleBadge.bg },
      });
      slide.addText(roleBadge.label, {
        x: isRtl ? 0.82 : 8.82,
        y: 0.38,
        w: 3.66,
        h: 0.38,
        fontFace,
        fontSize: 10.5,
        bold: true,
        color: roleBadge.fg,
        align: 'center',
        valign: 'middle',
        rtlMode: isRtl,
      });
    }

    // Header Title, Curated SVG Icon Emblem & Subtitle
    const slideIconPng = resolveSlideIconData(s, design);
    const hasHeaderIcon = Boolean(slideIconPng);
    const iconSize = 0.62;
    const iconGap = 0.16;

    if (slideIconPng) {
      const iconX = isRtl ? 12.55 - iconSize : 0.75;
      slide.addImage({
        data: slideIconPng,
        x: iconX,
        y: 0.37,
        w: iconSize,
        h: iconSize,
        sizing: { type: 'contain', w: iconSize, h: iconSize },
      });
    }

    const baseTitleW = roleBadge ? 7.8 : 11.8;
    const titleW = hasHeaderIcon ? baseTitleW - (iconSize + iconGap) : baseTitleW;
    const titleX = isRtl
      ? roleBadge
        ? 4.75
        : 0.75
      : hasHeaderIcon
      ? 0.75 + iconSize + iconGap
      : 0.75;

    slide.addText(s.title, {
      x: titleX,
      y: 0.34,
      w: titleW,
      h: 0.72,
      fontFace,
      fontSize: fontScale.title,
      color: headerBarColor,
      bold: true,
      align: textAlign,
      valign: 'middle',
      rtlMode: isRtl,
    });

    const subtitleParts: string[] = [];
    if (s.subtitle?.trim()) subtitleParts.push(s.subtitle.trim());
    if (
      s.teachingStrategy?.trim() &&
      !subtitleParts.some((p) => p.includes(s.teachingStrategy!.trim()))
    ) {
      subtitleParts.push(
        isRtl ? `استراتيجية: ${s.teachingStrategy.trim()}` : `Strategy: ${s.teachingStrategy.trim()}`
      );
    }
    const headerSubline = subtitleParts.join('  ·  ');

    if (headerSubline) {
      slide.addText(headerSubline, {
        x: isRtl ? 0.75 : hasHeaderIcon ? 0.75 + iconSize + iconGap : 0.75,
        y: 1.06,
        w: hasHeaderIcon ? 11.8 - (iconSize + iconGap) : 11.8,
        h: 0.38,
        fontFace,
        fontSize: fontScale.subtitle,
        color: isAnswerSlide ? '0D9488' : accent,
        bold: true,
        align: textAlign,
        rtlMode: isRtl,
      });
    }

    // Divider line
    slide.addShape(pptx.ShapeType.line, {
      x: 0.75,
      y: 1.54,
      w: 11.83,
      h: 0,
      line: { color: isAnswerSlide ? 'A7F3D0' : contentDividerCol, width: 1 },
    });

    // Optional Custom Accent Quote Card (supports explicit quoteCard OR Quranic/Hadith sacredCitation on any slide)
    const resolvedQuote = resolveSlideQuoteCard(s, design.accentQuoteStyle || 'gold');
    let bodyStartY = 1.7;
    if (resolvedQuote && s.layout !== 'quote_spotlight') {
      const quoteBoxH = resolvedQuote.attribution ? 1.12 : 1.02;
      addAccentQuoteCard(
        pptx,
        slide,
        resolvedQuote,
        { x: 0.75, y: 1.66, w: 11.83, h: quoteBoxH },
        themePalette,
        { fontFace, isRtl, isAnswerSlide }
      );
      bodyStartY = 1.66 + quoteBoxH + 0.16;
    }

    const showTimelineRibbon =
      design.includeSlideTimelineRibbon !== false &&
      s.showTimelineStrip !== false &&
      s.layout !== 'timeline_infographic' &&
      lessonTimelinePhases.length >= 2;
    const contentBottomY = showTimelineRibbon ? 6.18 : 6.66;
    const maxBullets = design.slideDensity === 'light' ? 4 : 6;
    const bullets = (s.bullets || []).slice(0, maxBullets);
    const availableH = Math.max(2.6, contentBottomY - bodyStartY);
    const hasBottomBanner = Boolean(
      s.homeworkTask?.trim() || s.formativeQuestion?.trim() || s.callout?.trim()
    );

    // Helper for bottom homework / formative / callout strip
    const renderBottomStrip = (yPos: number, height: number) => {
      const hasHomework = Boolean(s.homeworkTask?.trim());
      const isFormative = Boolean(s.formativeQuestion?.trim());
      const isClosingLike =
        s.slideRole === 'closing_question' ||
        s.slideRole === 'closing_answer' ||
        s.layout === 'assessment' ||
        s.layout === 'summary';

      let bottomText = '';
      if (hasHomework && (isClosingLike || !isFormative)) {
        bottomText = `${isRtl ? 'تكليف بسيط لتثبيت المعلومة: ' : 'Simple Homework Task: '}${s.homeworkTask!.trim()}`;
      } else if (isFormative) {
        bottomText = `${isRtl ? 'تقويم بنائي سريع: ' : 'Quick Formative Check: '}${s.formativeQuestion!.trim()}`;
      } else {
        bottomText = (s.callout || '').trim();
      }
      if (!bottomText) return;

      const stripFill =
        hasHomework && isClosingLike
          ? '1E3A5F'
          : isFormative
          ? primary
          : isAnswerSlide
          ? emerald
          : primary;
      const stripBorder =
        hasHomework && isClosingLike ? accent : isFormative ? accent : isAnswerSlide ? emerald : accent;

      slide.addShape(pptx.ShapeType.roundRect, {
        x: 0.75,
        y: yPos,
        w: 11.83,
        h: height,
        rectRadius: 0.08,
        fill: { color: stripFill },
        line: { color: stripBorder, width: 1.2 },
      });
      slide.addText(bottomText, {
        x: 1.0,
        y: yPos + 0.06,
        w: 11.33,
        h: height - 0.12,
        fontFace,
        fontSize: 13.5,
        bold: true,
        color: 'FFFFFF',
        align: textAlign,
        valign: 'middle',
        rtlMode: isRtl,
      });
    };

    // 1.5 Dedicated Full-Slide Structured Lesson Timeline Infographic Layout
    if (s.layout === 'timeline_infographic') {
      const timelineH = hasBottomBanner ? Math.max(2.8, availableH - 0.98) : availableH - 0.1;
      const customPhases =
        bullets.length >= 2 && s.bullets.some((b) => b.includes(':'))
          ? bullets.slice(0, 5).map((raw, bIdx) => {
              const parts = raw.split(/[:–—]/);
              const label = (parts[0] || '').trim() || (isRtl ? `المرحلة ${bIdx + 1}` : `Phase ${bIdx + 1}`);
              const summary = parts.slice(1).join(':').trim() || raw;
              const matchPlan = lessonTimelinePhases[bIdx];
              return {
                id: `custom_tl_${bIdx}`,
                label,
                minutes: matchPlan?.minutes || Math.max(5, Math.round((project.durationMinutes || 35) / Math.min(5, bullets.length))),
                summary,
                strategy: matchPlan?.strategy,
              };
            })
          : lessonTimelinePhases;

      renderTimelineInfographicSlideBody(
        pptx,
        slide,
        customPhases,
        { x: 0.75, y: bodyStartY, w: 11.83, h: timelineH },
        themePalette,
        { fontFace, bodyFontSize: fontScale.body, isRtl }
      );

      if (hasBottomBanner) {
        const bottomY = bodyStartY + timelineH + 0.14;
        const bottomH = Math.min(0.84, Math.max(0.55, contentBottomY - bottomY));
        renderBottomStrip(bottomY, bottomH);
      }
    } else if (s.layout === 'quote_spotlight') {
      // 1.6 Dedicated Editorial Accent Quote Card Spotlight Layout
      const heroQuote = resolvedQuote || {
        text: (s.callout || bullets[0] || s.subtitle || s.title).trim(),
        attribution: project.subject,
        accentStyle: design.accentQuoteStyle || 'gold',
      };
      const reflectionBullets = resolvedQuote ? bullets : bullets.slice(1);
      const spotlightH = hasBottomBanner && s.homeworkTask?.trim()
        ? Math.max(2.7, availableH - 0.96)
        : availableH - 0.1;

      renderQuoteSpotlightSlideBody(
        pptx,
        slide,
        heroQuote,
        reflectionBullets,
        { x: 0.75, y: bodyStartY, w: 11.83, h: spotlightH },
        themePalette,
        { fontFace, bodyFontSize: fontScale.body, isRtl, isAnswerSlide }
      );

      if (hasBottomBanner && s.homeworkTask?.trim()) {
        const bottomY = bodyStartY + spotlightH + 0.14;
        const bottomH = Math.min(0.84, Math.max(0.55, contentBottomY - bottomY));
        renderBottomStrip(bottomY, bottomH);
      }
    } else if (s.layout === 'multi_column') {
      // 1.7 Dedicated Multi-Column (2 or 3 Column) Structured Editorial Layout
      const multiH = hasBottomBanner ? Math.max(2.5, availableH - 0.96) : availableH - 0.1;
      renderMultiColumnSlideBody(
        pptx,
        slide,
        bullets,
        { x: 0.75, y: bodyStartY, w: 11.83, h: multiH },
        themePalette,
        {
          fontFace,
          bodyFontSize: fontScale.body,
          isRtl,
          columnCount: s.columnCount,
        }
      );

      if (hasBottomBanner) {
        const bottomY = bodyStartY + multiH + 0.14;
        const bottomH = Math.min(0.84, Math.max(0.55, contentBottomY - bottomY));
        renderBottomStrip(bottomY, bottomH);
      }
    } else if (s.layout === 'diagram_flow' && bullets.length >= 2) {
      // 1.8 Native Editable Process / Chevron Step Flow Infographic
      const mainH = hasBottomBanner ? Math.max(2.6, availableH - 0.96) : availableH - 0.1;
      renderNativeProcessStepsSlide(
        pptx,
        slide,
        bullets,
        { x: 0.75, y: bodyStartY, w: 11.83, h: mainH },
        themePalette,
        { fontFace, bodyFontSize: fontScale.body, isRtl }
      );
      if (hasBottomBanner) {
        const bottomY = bodyStartY + mainH + 0.14;
        const bottomH = Math.min(0.84, Math.max(0.55, contentBottomY - bottomY));
        renderBottomStrip(bottomY, bottomH);
      }
    } else if (s.layout === 'comparison_vs' && bullets.length >= 2) {
      // 1.9 Native Editable Dual-Column VS Comparison Infographic
      const mainH = hasBottomBanner ? Math.max(2.6, availableH - 0.96) : availableH - 0.1;
      renderNativeComparisonVsSlide(
        pptx,
        slide,
        bullets,
        { x: 0.75, y: bodyStartY, w: 11.83, h: mainH },
        themePalette,
        { fontFace, bodyFontSize: fontScale.body, isRtl }
      );
      if (hasBottomBanner) {
        const bottomY = bodyStartY + mainH + 0.14;
        const bottomH = Math.min(0.84, Math.max(0.55, contentBottomY - bottomY));
        renderBottomStrip(bottomY, bottomH);
      }
    } else if (s.layout === 'kpi_spotlight' && bullets.length >= 2) {
      // 1.10 Native Editable KPI / Concept Spotlight Cards
      const mainH = hasBottomBanner ? Math.max(2.6, availableH - 0.96) : availableH - 0.1;
      renderNativeKpiCardsSlide(
        pptx,
        slide,
        bullets,
        { x: 0.75, y: bodyStartY, w: 11.83, h: mainH },
        themePalette,
        { fontFace, bodyFontSize: fontScale.body, isRtl }
      );
      if (hasBottomBanner) {
        const bottomY = bodyStartY + mainH + 0.14;
        const bottomH = Math.min(0.84, Math.max(0.55, contentBottomY - bottomY));
        renderBottomStrip(bottomY, bottomH);
      }
    } else if (s.layout === 'bloom_ladder' && bullets.length >= 2) {
      // 1.11 Native Editable Bloom's Taxonomy Mastery Ladder
      const mainH = hasBottomBanner ? Math.max(2.6, availableH - 0.96) : availableH - 0.1;
      renderNativeBloomLadderSlide(
        pptx,
        slide,
        bullets,
        { x: 0.75, y: bodyStartY, w: 11.83, h: mainH },
        themePalette,
        { fontFace, bodyFontSize: fontScale.body, isRtl }
      );
      if (hasBottomBanner) {
        const bottomY = bodyStartY + mainH + 0.14;
        const bottomH = Math.min(0.84, Math.max(0.55, contentBottomY - bottomY));
        renderBottomStrip(bottomY, bottomH);
      }
    } else if (s.layout === 'pedagogical_arc' && bullets.length >= 2) {
      // 1.12 Native Editable Pedagogical Sequence Arc Infographic
      const mainH = hasBottomBanner ? Math.max(2.6, availableH - 0.96) : availableH - 0.1;
      renderNativePedagogicalArcSlide(
        pptx,
        slide,
        bullets,
        { x: 0.75, y: bodyStartY, w: 11.83, h: mainH },
        themePalette,
        { fontFace, bodyFontSize: fontScale.body, isRtl }
      );
      if (hasBottomBanner) {
        const bottomY = bodyStartY + mainH + 0.14;
        const bottomH = Math.min(0.84, Math.max(0.55, contentBottomY - bottomY));
        renderBottomStrip(bottomY, bottomH);
      }
    } else if (s.layout === 'evidence_pillars' && bullets.length >= 2) {
      // 1.13 Native Editable Architectural Evidence & Pillars Infographic
      const mainH = hasBottomBanner ? Math.max(2.6, availableH - 0.96) : availableH - 0.1;
      renderNativeEvidencePillarsSlide(
        pptx,
        slide,
        bullets,
        { x: 0.75, y: bodyStartY, w: 11.83, h: mainH },
        themePalette,
        {
          fontFace,
          bodyFontSize: fontScale.body,
          isRtl,
          pedimentLabel: s.keyIdea || s.subtitle || s.title,
        }
      );
      if (hasBottomBanner) {
        const bottomY = bodyStartY + mainH + 0.14;
        const bottomH = Math.min(0.84, Math.max(0.55, contentBottomY - bottomY));
        renderBottomStrip(bottomY, bottomH);
      }
    } else if (s.layout === 'cause_effect' && bullets.length >= 2) {
      // 1.14 Native Editable Cause -> Impact Pedagogical Flow Infographic
      const mainH = hasBottomBanner ? Math.max(2.6, availableH - 0.96) : availableH - 0.1;
      renderNativeCauseEffectSlide(
        pptx,
        slide,
        bullets,
        { x: 0.75, y: bodyStartY, w: 11.83, h: mainH },
        themePalette,
        { fontFace, bodyFontSize: fontScale.body, isRtl }
      );
      if (hasBottomBanner) {
        const bottomY = bodyStartY + mainH + 0.14;
        const bottomH = Math.min(0.84, Math.max(0.55, contentBottomY - bottomY));
        renderBottomStrip(bottomY, bottomH);
      }
    } else if (validChart && !(s.tableData && s.tableData.headers?.length > 0)) {
      // 2. Native Editable Chart Split Layout (Highest visual priority when slide has chartData & no table)
      const panelH = hasBottomBanner ? Math.max(2.5, availableH - 0.96) : availableH - 0.1;
      const textX = isRtl ? 7.0 : 0.75;
      const textW = 5.58;
      const chartX = isRtl ? 0.75 : 6.65;
      const chartW = 5.93;

      if (isAnswerSlide) {
        slide.addShape(pptx.ShapeType.roundRect, {
          x: textX,
          y: bodyStartY,
          w: textW,
          h: panelH,
          rectRadius: 0.1,
          fill: { color: emeraldSurface },
          line: { color: emeraldBorder, width: 1.25 },
        });
      }

      slide.addText(
        bullets.map((b) => ({
          text: b,
          options: { bullet: true, breakLine: true, rtlMode: isRtl },
        })),
        {
          x: isAnswerSlide ? textX + 0.2 : textX,
          y: bodyStartY + (isAnswerSlide ? 0.16 : 0.06),
          w: isAnswerSlide ? textW - 0.4 : textW,
          h: panelH - (isAnswerSlide ? 0.3 : 0.1),
          fontFace,
          fontSize: fontScale.body - 0.5,
          color: isAnswerSlide ? '064E3B' : textCol,
          align: textAlign,
          valign: 'top',
          rtlMode: isRtl,
          paraSpaceAfter: 10,
        }
      );

      addNativeChartPanel(
        pptx,
        slide,
        validChart,
        { x: chartX, y: bodyStartY, w: chartW, h: panelH },
        {
          primary,
          accent,
          emerald,
          textCol,
          borderColor: isAnswerSlide ? emeraldBorder : 'DCE3EE',
        },
        fontFace
      );

      if (hasBottomBanner) {
        const bottomY = bodyStartY + panelH + 0.14;
        const bottomH = Math.min(0.84, Math.max(0.55, contentBottomY - bottomY));
        renderBottomStrip(bottomY, bottomH);
      }
    } else if (isAnswerSlide) {
      // 3. Dedicated Double-Slide Answer & Feedback Layout + Crisp Editorial Illustration
      const mainH = hasBottomBanner ? Math.max(2.35, availableH - 0.96) : availableH - 0.1;
      const hasVisual = Boolean(slideImgData);
      const ansX = hasVisual ? (isRtl ? 5.15 : 0.75) : 0.75;
      const ansW = hasVisual ? 7.43 : 11.83;

      slide.addShape(pptx.ShapeType.roundRect, {
        x: ansX,
        y: bodyStartY,
        w: ansW,
        h: mainH,
        rectRadius: 0.1,
        fill: { color: emeraldSurface },
        line: { color: emeraldBorder, width: 1.3 },
      });

      slide.addText(
        bullets.map((b) => ({
          text: b,
          options: { bullet: true, breakLine: true, rtlMode: isRtl },
        })),
        {
          x: ansX + 0.22,
          y: bodyStartY + 0.16,
          w: ansW - 0.44,
          h: mainH - 0.3,
          fontFace,
          fontSize: fontScale.body,
          color: '064E3B',
          align: textAlign,
          valign: 'top',
          rtlMode: isRtl,
          paraSpaceAfter: 10,
        }
      );

      if (slideImgData) {
        addFramedIllustration(
          pptx,
          slide,
          slideImgData,
          {
            x: isRtl ? 0.75 : 8.48,
            y: bodyStartY,
            w: 4.1,
            h: mainH,
          },
          emeraldBorder,
          s.illustrationCaption || undefined,
          { fontFace, textColor: '065F46', isRtl }
        );
      }

      if (hasBottomBanner) {
        const bottomY = bodyStartY + mainH + 0.14;
        const bottomH = Math.min(0.84, Math.max(0.55, contentBottomY - bottomY));
        renderBottomStrip(bottomY, bottomH);
      }
    } else if (s.tableData && s.tableData.headers?.length > 0 && s.tableData.rows?.length > 0) {
      // 4. Editable Native Comparison Table Layout
      const tableRows: PptxGenJS.TableRow[] = [
        s.tableData.headers.map((h) => ({
          text: h,
          options: {
            fill: { color: primary },
            color: 'FFFFFF',
            bold: true,
            fontFace,
            fontSize: 13.5,
            align: textAlign,
            rtlMode: isRtl,
          },
        })),
        ...s.tableData.rows.map((r, rIdx) =>
          r.map((cell) => ({
            text: cell,
            options: {
              fill: { color: rIdx % 2 === 0 ? softSurface : bg },
              color: textCol,
              fontFace,
              fontSize: 13,
              align: textAlign,
              rtlMode: isRtl,
            },
          }))
        ),
      ];

      slide.addTable(tableRows, {
        x: 0.75,
        y: bodyStartY,
        w: 11.83,
        border: { type: 'solid', pt: 1, color: 'CBD5E1' },
        margin: [0.09, 0.13, 0.09, 0.13],
      });

      if (bullets.length > 0) {
        slide.addText(
          bullets.map((b) => ({
            text: b,
            options: { bullet: true, breakLine: true, rtlMode: isRtl },
          })),
          {
            x: 0.75,
            y: Math.min(4.75, bodyStartY + 2.55),
            w: 11.83,
            h: 1.75,
            fontFace,
            fontSize: fontScale.body - 1,
            color: textCol,
            align: textAlign,
            rtlMode: isRtl,
            paraSpaceAfter: 8,
          }
        );
      }
    } else if (s.layout === 'diagram_flow' && bullets.length >= 2) {
      // 5. Native Editable Sequential Flowchart / Diagram with genuine PowerPoint Shapes & Arrows
      const steps = bullets.slice(0, 4);
      const count = steps.length;
      const gap = 0.48;
      const totalW = 11.83;
      const boxW = (totalW - gap * (count - 1)) / count;
      const boxY = bodyStartY + 0.1;
      const boxH = hasBottomBanner ? Math.max(2.25, availableH - 1.08) : Math.max(2.6, availableH - 0.24);

      steps.forEach((stepText, idx) => {
        const visualIdx = isRtl ? count - 1 - idx : idx;
        const x = 0.75 + visualIdx * (boxW + gap);
        const stepAccent = isKidsAudience
          ? kidsStepAccents[idx % kidsStepAccents.length]
          : idx % 2 === 0
          ? primary
          : accent;

        slide.addShape(pptx.ShapeType.roundRect, {
          x,
          y: boxY,
          w: boxW,
          h: boxH,
          rectRadius: 0.12,
          fill: { color: contentCardSurface },
          line: { color: stepAccent, width: 1.4 },
        });

        // Top color bar inside diagram shape for clear visual hierarchy
        slide.addShape(pptx.ShapeType.rect, {
          x: x + 0.14,
          y: boxY + 0.08,
          w: boxW - 0.28,
          h: 0.08,
          fill: { color: stepAccent },
          line: { color: stepAccent },
        });

        // Native circular number emblem
        slide.addShape(pptx.ShapeType.ellipse, {
          x: x + boxW / 2 - 0.3,
          y: boxY + 0.28,
          w: 0.6,
          h: 0.6,
          fill: { color: stepAccent },
          line: { color: stepAccent },
        });

        slide.addText(`${idx + 1}`, {
          x: x + boxW / 2 - 0.3,
          y: boxY + 0.28,
          w: 0.6,
          h: 0.6,
          fontFace: 'Calibri',
          fontSize: 16,
          bold: true,
          color: 'FFFFFF',
          align: 'center',
          valign: 'middle',
        });

        slide.addText(stepText, {
          x: x + 0.18,
          y: boxY + 1.02,
          w: boxW - 0.36,
          h: boxH - 1.2,
          fontFace,
          fontSize: fontScale.body - 1,
          color: contentTextCol,
          align: 'center',
          valign: 'top',
          rtlMode: isRtl,
        });

        if (idx < count - 1) {
          const arrowW = gap - 0.16;
          const arrowX = isRtl ? x - gap + 0.08 : x + boxW + 0.08;
          slide.addShape(isRtl ? pptx.ShapeType.leftArrow : pptx.ShapeType.rightArrow, {
            x: arrowX,
            y: boxY + boxH / 2 - 0.16,
            w: arrowW,
            h: 0.32,
            fill: { color: accent },
            line: { color: accent },
          });
        }
      });

      if (hasBottomBanner) {
        const bottomY = bodyStartY + boxH + 0.18;
        const bottomH = Math.min(0.84, Math.max(0.55, contentBottomY - bottomY));
        renderBottomStrip(bottomY, bottomH);
      }
    } else if (s.layout === 'cards_grid' || s.layout === 'objectives') {
      // 6. Objectives / Cards Grid + Ascending Pathway Illustration on opposite edge
      const useVisualSide = Boolean(slideImgData) && bullets.length <= 5;
      if (useVisualSide && slideImgData) {
        const cardsX = isRtl ? 5.15 : 0.75;
        const cardsW = 7.43;
        const gapY = 0.14;
        const count = Math.max(1, bullets.length);
        const cardH = Math.min(1.08, (availableH - 0.12 - gapY * (count - 1)) / count);

        bullets.forEach((bulletText, idx) => {
          const y = bodyStartY + idx * (cardH + gapY);
          slide.addShape(pptx.ShapeType.roundRect, {
            x: cardsX,
            y,
            w: cardsW,
            h: cardH,
            rectRadius: 0.08,
            fill: { color: softSurface },
            line: { color: 'DCE3EE', width: 1 },
          });

          slide.addText(`${idx + 1}`, {
            x: isRtl ? cardsX + cardsW - 0.62 : cardsX + 0.16,
            y: y + (cardH - 0.44) / 2,
            w: 0.44,
            h: 0.44,
            fontFace: 'Calibri',
            fontSize: 13,
            bold: true,
            color: 'FFFFFF',
            fill: { color: primary },
            align: 'center',
            valign: 'middle',
          });

          slide.addText(bulletText, {
            x: isRtl ? cardsX + 0.18 : cardsX + 0.74,
            y: y + 0.06,
            w: cardsW - 0.92,
            h: cardH - 0.12,
            fontFace,
            fontSize: fontScale.body - 1,
            color: textCol,
            align: textAlign,
            valign: 'middle',
            rtlMode: isRtl,
          });
        });

        addFramedIllustration(
          pptx,
          slide,
          slideImgData,
          {
            x: isRtl ? 0.75 : 8.48,
            y: bodyStartY,
            w: 4.1,
            h: Math.min(4.65, availableH - 0.12),
          },
          accent,
          s.illustrationCaption || undefined,
          { fontFace, textColor: mutedText, isRtl }
        );
      } else {
        // Multi-Column Editorial Grid (2 or 3 columns with top accents & heading/body split)
        renderMultiColumnSlideBody(
          pptx,
          slide,
          bullets,
          { x: 0.75, y: bodyStartY, w: 11.83, h: Math.max(2.4, availableH - 0.1) },
          themePalette,
          {
            fontFace,
            bodyFontSize: fontScale.body,
            isRtl,
            columnCount: s.columnCount || (bullets.length === 3 || bullets.length === 6 ? 3 : 2),
          }
        );
      }
    } else if (s.layout === 'content_split' || s.layout === 'activity' || s.layout === 'warmup') {
      // 7. Asymmetric 2-Column Split adapted to each template's bullet architecture
      const mainX = isRtl ? 5.15 : 0.75;
      const mainW = 7.43;
      const sideX = isRtl ? 0.75 : 8.48;
      const sideW = 4.1;
      const splitH = Math.max(2.9, availableH - 0.12);

      if (templateProfile.bulletVariant === 'framed_cards' || templateProfile.bulletVariant === 'numbered_steps') {
        const count = Math.max(1, bullets.length);
        const gapY = 0.12;
        const rowH = Math.min(0.95, (splitH - gapY * (count - 1)) / count);
        bullets.forEach((bText, idx) => {
          const y = bodyStartY + idx * (rowH + gapY);
          slide.addShape(pptx.ShapeType.roundRect, {
            x: mainX,
            y,
            w: mainW,
            h: rowH,
            rectRadius: 0.08,
            fill: { color: contentCardSurface },
            line: { color: contentCardBorder, width: 1 },
          });
          if (templateProfile.bulletVariant === 'numbered_steps') {
            slide.addText(`${idx + 1}`, {
              x: isRtl ? mainX + mainW - 0.56 : mainX + 0.14,
              y: y + (rowH - 0.4) / 2,
              w: 0.4,
              h: 0.4,
              fontFace: 'Calibri',
              fontSize: 12.5,
              bold: true,
              color: 'FFFFFF',
              fill: { color: idx === 0 ? accent : primary },
              align: 'center',
              valign: 'middle',
            });
          } else {
            slide.addShape(pptx.ShapeType.ellipse, {
              x: isRtl ? mainX + mainW - 0.34 : mainX + 0.18,
              y: y + (rowH - 0.14) / 2,
              w: 0.14,
              h: 0.14,
              fill: { color: accent },
              line: { color: accent },
            });
          }
          const padStart = templateProfile.bulletVariant === 'numbered_steps' ? 0.68 : 0.44;
          slide.addText(bText, {
            x: isRtl ? mainX + 0.16 : mainX + padStart,
            y: y + 0.06,
            w: mainW - padStart - 0.16,
            h: rowH - 0.12,
            fontFace,
            fontSize: fontScale.body - 0.8,
            color: contentTextCol,
            align: textAlign,
            valign: 'middle',
            rtlMode: isRtl,
          });
        });
      } else {
        slide.addText(
          bullets.map((b) => ({
            text: b,
            options: { bullet: true, breakLine: true, rtlMode: isRtl },
          })),
          {
            x: mainX,
            y: bodyStartY,
            w: mainW,
            h: splitH,
            fontFace,
            fontSize: fontScale.body,
            color: contentTextCol,
            align: textAlign,
            valign: 'top',
            rtlMode: isRtl,
            paraSpaceAfter: 11,
          }
        );
      }

      const isDarkSide = s.layout === 'warmup' || s.layout === 'activity' || s.slideRole === 'inquiry_activity';
      const sideHeading =
        s.layout === 'warmup'
          ? isRtl
            ? 'سؤال التهيئة والنقاش'
            : 'Opening Inquiry'
          : s.layout === 'activity' || s.slideRole === 'inquiry_activity'
          ? isRtl
            ? 'نشاط صفي استقصائي'
            : 'Classroom Inquiry Activity'
          : isRtl
          ? 'نقطة محورية للنقاش'
          : 'Key Inquiry Prompt';

      if (slideImgData) {
        const imgCardH = Math.min(2.65, Math.max(1.85, splitH * 0.57));
        addFramedIllustration(
          pptx,
          slide,
          slideImgData,
          { x: sideX, y: bodyStartY, w: sideW, h: imgCardH },
          accent,
          undefined,
          { fontFace, textColor: mutedText, isRtl }
        );

        const promptY = bodyStartY + imgCardH + 0.16;
        const promptH = Math.max(1.0, splitH - imgCardH - 0.16);

        slide.addShape(pptx.ShapeType.roundRect, {
          x: sideX,
          y: promptY,
          w: sideW,
          h: promptH,
          rectRadius: 0.1,
          fill: { color: isDarkSide ? primary : softSurface },
          line: { color: accent, width: 1.3 },
        });

        slide.addText(sideHeading, {
          x: sideX + 0.18,
          y: promptY + 0.1,
          w: sideW - 0.36,
          h: 0.32,
          fontFace,
          fontSize: 12,
          bold: true,
          color: accent,
          align: textAlign,
          rtlMode: isRtl,
        });

        slide.addText(
          s.callout || s.visualDirection?.mediaDescription || s.speakerNotes || '',
          {
            x: sideX + 0.18,
            y: promptY + 0.42,
            w: sideW - 0.36,
            h: Math.max(0.5, promptH - 0.5),
            fontFace,
            fontSize: 11.5,
            color: isDarkSide ? 'FFFFFF' : textCol,
            align: textAlign,
            valign: 'top',
            rtlMode: isRtl,
          }
        );
      } else {
        slide.addShape(pptx.ShapeType.roundRect, {
          x: sideX,
          y: bodyStartY,
          w: sideW,
          h: splitH,
          rectRadius: 0.1,
          fill: { color: isDarkSide ? primary : softSurface },
          line: { color: accent, width: 1.5 },
        });
        slide.addText(sideHeading, {
          x: sideX + 0.22,
          y: bodyStartY + 0.22,
          w: sideW - 0.44,
          h: 0.45,
          fontFace,
          fontSize: 14,
          bold: true,
          color: accent,
          align: textAlign,
          rtlMode: isRtl,
        });
        slide.addText(s.callout || s.visualDirection?.mediaDescription || '', {
          x: sideX + 0.22,
          y: bodyStartY + 0.78,
          w: sideW - 0.44,
          h: splitH - 0.98,
          fontFace,
          fontSize: 13.5,
          color: isDarkSide ? 'FFFFFF' : textCol,
          align: textAlign,
          valign: 'top',
          rtlMode: isRtl,
        });
      }
    } else if (s.layout === 'quiz' || s.layout === 'assessment') {
      // 8. Structured Editable Question & Quick-Choice Cards + Contextual Illustration
      const qItems = bullets.slice(0, 4);
      const quickOptions = (s.quickCheckOptions || []).filter((o) => o && o.trim()).slice(0, 4);
      const cardAreaH = hasBottomBanner ? Math.max(2.35, availableH - 0.96) : availableH - 0.1;
      const hasVisual = Boolean(slideImgData);
      const qX = hasVisual ? (isRtl ? 5.15 : 0.75) : 0.75;
      const qW = hasVisual ? 7.43 : 11.83;

      if (quickOptions.length >= 2) {
        // Render focused thinking question card on top + crisp 2x2 A/B/C/D option cards
        const promptH = Math.min(1.55, cardAreaH * 0.38);
        slide.addShape(pptx.ShapeType.roundRect, {
          x: qX,
          y: bodyStartY,
          w: qW,
          h: promptH,
          rectRadius: 0.1,
          fill: { color: primary },
          line: { color: accent, width: 1.4 },
        });
        slide.addText(qItems.join('\n'), {
          x: qX + 0.24,
          y: bodyStartY + 0.1,
          w: qW - 0.48,
          h: promptH - 0.2,
          fontFace,
          fontSize: fontScale.body,
          bold: true,
          color: 'FFFFFF',
          align: textAlign,
          valign: 'middle',
          rtlMode: isRtl,
        });

        const optStartY = bodyStartY + promptH + 0.18;
        const optAreaH = Math.max(1.5, cardAreaH - promptH - 0.18);
        const cols = 2;
        const rows = Math.ceil(quickOptions.length / cols);
        const gapX = 0.22;
        const gapY = 0.18;
        const optW = (qW - gapX) / cols;
        const optH = Math.min(1.15, (optAreaH - gapY * (rows - 1)) / rows);
        const optionLetters = isRtl ? ['أ', 'ب', 'ج', 'د'] : ['A', 'B', 'C', 'D'];

        quickOptions.forEach((optText, idx) => {
          const row = Math.floor(idx / cols);
          const col = idx % cols;
          const visualCol = isRtl ? cols - 1 - col : col;
          const ox = qX + visualCol * (optW + gapX);
          const oy = optStartY + row * (optH + gapY);
          const badgeColor = isKidsAudience ? kidsStepAccents[idx % kidsStepAccents.length] : primary;

          slide.addShape(pptx.ShapeType.roundRect, {
            x: ox,
            y: oy,
            w: optW,
            h: optH,
            rectRadius: 0.1,
            fill: { color: contentCardSurface },
            line: { color: badgeColor, width: 1.2 },
          });

          slide.addShape(pptx.ShapeType.ellipse, {
            x: isRtl ? ox + optW - 0.56 : ox + 0.14,
            y: oy + (optH - 0.42) / 2,
            w: 0.42,
            h: 0.42,
            fill: { color: badgeColor },
            line: { color: badgeColor },
          });

          slide.addText(optionLetters[idx] || `${idx + 1}`, {
            x: isRtl ? ox + optW - 0.56 : ox + 0.14,
            y: oy + (optH - 0.42) / 2,
            w: 0.42,
            h: 0.42,
            fontFace,
            fontSize: 12,
            bold: true,
            color: 'FFFFFF',
            align: 'center',
            valign: 'middle',
          });

          slide.addText(optText, {
            x: isRtl ? ox + 0.14 : ox + 0.66,
            y: oy + 0.08,
            w: optW - 0.8,
            h: optH - 0.16,
            fontFace,
            fontSize: fontScale.body - 1,
            color: contentTextCol,
            align: textAlign,
            valign: 'middle',
            rtlMode: isRtl,
          });
        });
      } else {
        const gapY = 0.16;
        const cardH = Math.min(1.45, (cardAreaH - gapY * (Math.max(1, qItems.length) - 1)) / Math.max(1, qItems.length));

        qItems.forEach((qText, idx) => {
          const y = bodyStartY + idx * (cardH + gapY);
          const badgeColor = isKidsAudience ? kidsStepAccents[idx % kidsStepAccents.length] : primary;
          slide.addShape(pptx.ShapeType.roundRect, {
            x: qX,
            y,
            w: qW,
            h: cardH,
            rectRadius: 0.08,
            fill: { color: contentCardSurface },
            line: { color: isKidsAudience ? badgeColor : accent, width: 1.1 },
          });
          slide.addText(`${isRtl ? 'س' : 'Q'}${idx + 1}`, {
            x: isRtl ? qX + qW - 0.78 : qX + 0.16,
            y: y + (cardH - 0.48) / 2,
            w: 0.6,
            h: 0.48,
            fontFace,
            fontSize: 12.5,
            bold: true,
            color: 'FFFFFF',
            fill: { color: badgeColor },
            align: 'center',
            valign: 'middle',
          });
          slide.addText(qText, {
            x: isRtl ? qX + 0.18 : qX + 0.9,
            y: y + 0.08,
            w: qW - 1.08,
            h: cardH - 0.16,
            fontFace,
            fontSize: fontScale.body - 0.5,
            color: contentTextCol,
            align: textAlign,
            valign: 'middle',
            rtlMode: isRtl,
          });
        });
      }

      if (slideImgData) {
        addFramedIllustration(
          pptx,
          slide,
          slideImgData,
          {
            x: isRtl ? 0.75 : 8.48,
            y: bodyStartY,
            w: 4.1,
            h: cardAreaH,
          },
          accent,
          s.illustrationCaption || undefined,
          { fontFace, textColor: contentMutedText, isRtl, isDarkBg: darkContent }
        );
      }

      if (hasBottomBanner) {
        const bottomY = bodyStartY + cardAreaH + 0.14;
        const bottomH = Math.min(0.84, Math.max(0.55, contentBottomY - bottomY));
        renderBottomStrip(bottomY, bottomH);
      }
    } else if (
      (s.columnCount === 2 || s.columnCount === 3 || (design.autoMultiColumn !== false && !slideImgData && bullets.length >= 4)) &&
      bullets.length >= 2
    ) {
      // 9A. Smart Multi-Column Card Layout for dense standard / summary slides
      const mainH = hasBottomBanner ? Math.max(2.35, availableH - 0.96) : availableH - 0.1;
      renderMultiColumnSlideBody(
        pptx,
        slide,
        bullets,
        { x: 0.75, y: bodyStartY, w: 11.83, h: mainH },
        themePalette,
        {
          fontFace,
          bodyFontSize: fontScale.body,
          isRtl,
          columnCount: s.columnCount,
        }
      );

      if (hasBottomBanner) {
        const bottomY = bodyStartY + mainH + 0.14;
        const bottomH = Math.min(0.84, Math.max(0.55, contentBottomY - bottomY));
        renderBottomStrip(bottomY, bottomH);
      }
    } else {
      // 9. Standard structured list / framed cards adapted to active template + Illustration Card
      const mainH = hasBottomBanner ? Math.max(2.35, availableH - 0.96) : availableH - 0.1;
      const hasVisual = Boolean(slideImgData);
      const listX = hasVisual ? (isRtl ? 5.15 : 0.75) : 0.75;
      const listW = hasVisual ? 7.43 : 11.83;

      const adaptedBodyFont = computeAdaptiveArabicFontSize(
        bullets,
        fontScale.body,
        10.5,
        hasVisual ? 38 : 60,
        mainH < 3.4 ? 8 : 11
      );

      if (templateProfile.bulletVariant === 'framed_cards' || templateProfile.bulletVariant === 'numbered_steps') {
        const count = Math.max(1, bullets.length);
        const gapY = 0.12;
        const rowH = Math.min(0.95, (mainH - gapY * (count - 1)) / count);
        bullets.forEach((bText, idx) => {
          const y = bodyStartY + idx * (rowH + gapY);
          slide.addShape(pptx.ShapeType.roundRect, {
            x: listX,
            y,
            w: listW,
            h: rowH,
            rectRadius: 0.08,
            fill: { color: contentCardSurface },
            line: { color: contentCardBorder, width: 1 },
          });
          if (templateProfile.bulletVariant === 'numbered_steps') {
            slide.addText(`${idx + 1}`, {
              x: isRtl ? listX + listW - 0.56 : listX + 0.14,
              y: y + (rowH - 0.4) / 2,
              w: 0.4,
              h: 0.4,
              fontFace: 'Calibri',
              fontSize: 12.5,
              bold: true,
              color: 'FFFFFF',
              fill: { color: idx === 0 ? accent : primary },
              align: 'center',
              valign: 'middle',
            });
          } else {
            slide.addShape(pptx.ShapeType.ellipse, {
              x: isRtl ? listX + listW - 0.34 : listX + 0.18,
              y: y + (rowH - 0.14) / 2,
              w: 0.14,
              h: 0.14,
              fill: { color: accent },
              line: { color: accent },
            });
          }
          const padStart = templateProfile.bulletVariant === 'numbered_steps' ? 0.68 : 0.44;
          slide.addText(bText, {
            x: isRtl ? listX + 0.16 : listX + padStart,
            y: y + 0.06,
            w: listW - padStart - 0.16,
            h: rowH - 0.12,
            fontFace,
            fontSize: Math.max(10, adaptedBodyFont - 0.6),
            color: contentTextCol,
            align: textAlign,
            valign: 'middle',
            rtlMode: isRtl,
          });
        });
      } else {
        slide.addText(
          bullets.map((b) => ({
            text: b,
            options: { bullet: true, breakLine: true, rtlMode: isRtl },
          })),
          {
            x: listX,
            y: bodyStartY,
            w: listW,
            h: mainH,
            fontFace,
            fontSize: adaptedBodyFont,
            color: contentTextCol,
            align: textAlign,
            valign: 'top',
            rtlMode: isRtl,
            paraSpaceAfter: 12,
          }
        );
      }

      if (slideImgData) {
        addFramedIllustration(
          pptx,
          slide,
          slideImgData,
          {
            x: isRtl ? 0.75 : 8.48,
            y: bodyStartY,
            w: 4.1,
            h: mainH,
          },
          accent,
          s.illustrationCaption || undefined,
          { fontFace, textColor: contentMutedText, isRtl, isDarkBg: darkContent }
        );
      }

      if (hasBottomBanner) {
        const bottomY = bodyStartY + mainH + 0.14;
        const bottomH = Math.min(0.84, Math.max(0.55, contentBottomY - bottomY));
        renderBottomStrip(bottomY, bottomH);
      }
    }

    // Across-All-Slides Structured Lesson Timeline Infographic Ribbon
    if (showTimelineRibbon) {
      const activePhaseIdx = resolveActiveTimelinePhaseIndex(
        s,
        i,
        totalSlides,
        lessonTimelinePhases.length
      );
      addSlideTimelineRibbon(
        pptx,
        slide,
        lessonTimelinePhases,
        activePhaseIdx,
        themePalette,
        { fontFace, isRtl, isAnswerSlide }
      );
    }

    // Consistent Institutional Footer Strip with Official Logo
    slide.addShape(pptx.ShapeType.line, {
      x: 0.75,
      y: 6.82,
      w: 11.83,
      h: 0,
      line: { color: isAnswerSlide ? 'A7F3D0' : contentDividerCol, width: 0.8 },
    });

    if (officialLogoData) {
      slide.addImage({
        data: officialLogoData,
        x: isRtl ? 12.14 : 0.75,
        y: 6.9,
        w: 0.42,
        h: 0.42,
        sizing: { type: 'contain', w: 0.42, h: 0.42 },
      });
    }

    const footerMeta = [
      institutionalFullLabel,
      project.subject,
      project.title,
      s.pageRef ? (isRtl ? `المرجع: ${s.pageRef}` : `Ref: ${s.pageRef}`) : '',
    ]
      .filter(Boolean)
      .join('  ·  ');

    slide.addText(footerMeta, {
      x: isRtl ? 2.05 : officialLogoData ? 1.26 : 0.75,
      y: 6.92,
      w: officialLogoData ? 9.98 : 10.45,
      h: 0.4,
      fontFace,
      fontSize: 9.8,
      bold: true,
      color: isAnswerSlide ? mutedText : contentMutedText,
      align: textAlign,
      valign: 'middle',
      rtlMode: isRtl,
    });

    slide.addText(`${i + 1} / ${totalSlides}`, {
      x: isRtl ? 0.75 : 11.35,
      y: 6.92,
      w: 1.22,
      h: 0.4,
      fontFace: 'Calibri',
      fontSize: 11,
      bold: true,
      color: isAnswerSlide ? emerald : darkContent ? accent : headerBarColor,
      align: isRtl ? 'left' : 'right',
      valign: 'middle',
    });
  }

  const output = await pptx.write({ outputType: 'nodebuffer' });
  const rawBuffer = Buffer.isBuffer(output) ? output : Buffer.from(output as ArrayBuffer);

  // Inject genuine PowerPoint OOXML slide transitions (<p:transition>) into ppt/slides/slide*.xml
  return injectPptxTransitions(rawBuffer, design.pptxTransition ?? 'fade');
}
