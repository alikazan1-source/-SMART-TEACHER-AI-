import PptxGenJS from 'pptxgenjs';
import type {
  LessonProject,
  PresentationSlide,
  SlideQuoteAccentStyle,
  SlideQuoteCard,
} from '../src/types/lesson';

export interface ResolvedTimelinePhase {
  id: string;
  label: string;
  minutes: number;
  summary: string;
  strategy?: string;
}

export interface PptxThemePalette {
  primary: string;
  accent: string;
  emerald: string;
  bg: string;
  textCol: string;
  contentTextCol: string;
  contentMutedText: string;
  contentCardSurface: string;
  contentCardBorder: string;
  softSurface: string;
  citationSurface: string;
  darkContent: boolean;
  isKidsAudience: boolean;
  kidsStepAccents: string[];
}

export interface PptxRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Splits a bullet like "التوحيد: إفراد الله بالعبادة" into { heading, body }
 * so multi-column cards display crisp editorial hierarchy automatically.
 */
export function splitColumnCardHeading(raw: string): { heading: string | null; body: string } {
  const clean = (raw || '').trim();
  if (!clean) return { heading: null, body: '' };
  const sepMatch = clean.match(/^([^:–—-]{3,42})\s*[:–—]\s+(.+)$/s);
  if (sepMatch) {
    return {
      heading: sepMatch[1].trim(),
      body: sepMatch[2].trim(),
    };
  }
  return { heading: null, body: clean };
}

/**
 * Extracts structured lesson timeline phases from lessonPlan.timeline,
 * falling back to officialPrepForm.rows or a balanced 4-phase lesson structure.
 */
export function resolveLessonTimelinePhases(
  project: LessonProject,
  isRtl: boolean
): ResolvedTimelinePhase[] {
  const planTimeline = project.lessonPlan?.timeline || [];
  if (planTimeline.length >= 2) {
    return planTimeline.slice(0, 5).map((block, idx) => ({
      id: block.id || `tl_${idx}`,
      label: (block.phase || (isRtl ? `المرحلة ${idx + 1}` : `Phase ${idx + 1}`)).trim(),
      minutes: Math.max(1, Number(block.minutes) || 5),
      summary: [block.teacherRole, block.studentRole]
        .filter((s) => Boolean(s && s.trim()))
        .join(' · ')
        .slice(0, 140),
      strategy: block.strategy?.trim() || undefined,
    }));
  }

  const officialRows = project.lessonPlan?.officialPrepForm?.rows || [];
  if (officialRows.length >= 2) {
    return officialRows.slice(0, 5).map((row, idx) => ({
      id: row.id || `prep_tl_${idx}`,
      label: (row.bloomLevel || (isRtl ? `الهدف ${idx + 1}` : `Step ${idx + 1}`)).trim(),
      minutes: Math.max(1, Number(row.minutes) || 5),
      summary: (row.objective || row.stepsAndActivities || '').trim().slice(0, 140),
      strategy: row.method?.trim() || undefined,
    }));
  }

  // Synthesize a structured 4-phase timeline scaled proportionally to durationMinutes
  const total = Math.max(15, Number(project.durationMinutes) || 35);
  const m1 = Math.max(3, Math.round(total * 0.15));
  const m2 = Math.max(5, Math.round(total * 0.35));
  const m3 = Math.max(5, Math.round(total * 0.30));
  const m4 = Math.max(3, total - m1 - m2 - m3);

  return isRtl
    ? [
        {
          id: 'syn_1',
          label: 'التهيئة والأهداف',
          minutes: m1,
          summary: 'إثارة الدافعية وربط الدرس بخبرات الطلاب ومخرجات التعلم.',
          strategy: 'العصف الذهني',
        },
        {
          id: 'syn_2',
          label: 'بناء المفاهيم',
          minutes: m2,
          summary: 'شرح الأفكار الرئيسة والشواهد والمقارنات الأساسية للدرس.',
          strategy: 'الحوار والمناقشة',
        },
        {
          id: 'syn_3',
          label: 'النشاط والتطبيق',
          minutes: m3,
          summary: 'تطبيق عملي وأنشطة صفية استقصائية لتعزيز الفهم.',
          strategy: 'التعلم التعاوني',
        },
        {
          id: 'syn_4',
          label: 'التقويم والخاتمة',
          minutes: m4,
          summary: 'قياس تحقق الأهداف، الخلاصة الجامعة، والتكليف البسيط.',
          strategy: 'التقويم البنائي',
        },
      ]
    : [
        {
          id: 'syn_1',
          label: 'Warm-Up & Goals',
          minutes: m1,
          summary: 'Spark curiosity and introduce measurable learning objectives.',
          strategy: 'Hook & Inquiry',
        },
        {
          id: 'syn_2',
          label: 'Core Concepts',
          minutes: m2,
          summary: 'Explore key ideas, examples, and structured explanations.',
          strategy: 'Guided Discovery',
        },
        {
          id: 'syn_3',
          label: 'Active Practice',
          minutes: m3,
          summary: 'Collaborative classroom tasks and applied thinking prompts.',
          strategy: 'Cooperative Learning',
        },
        {
          id: 'syn_4',
          label: 'Wrap-Up & Check',
          minutes: m4,
          summary: 'Formative check, key summary takeaways, and reflection.',
          strategy: 'Formative Check',
        },
      ];
}

/**
 * Determines which lesson timeline phase is active on a given slide so the
 * across-all-slides timeline ribbon highlights progress cleanly.
 */
export function resolveActiveTimelinePhaseIndex(
  slide: PresentationSlide,
  slideIndex: number,
  totalSlides: number,
  phaseCount: number
): number {
  if (phaseCount <= 1) return 0;
  if (
    slide.layout === 'warmup' ||
    slide.layout === 'objectives' ||
    slide.slideRole === 'warmup' ||
    slide.slideRole === 'objectives'
  ) {
    return 0;
  }
  if (
    slide.layout === 'summary' ||
    slide.layout === 'assessment' ||
    slide.slideRole === 'summary' ||
    slide.slideRole === 'closing_question' ||
    slide.slideRole === 'closing_answer'
  ) {
    return phaseCount - 1;
  }
  const contentSpan = Math.max(1, totalSlides - 2);
  const progress = Math.min(1, Math.max(0, (slideIndex - 1) / contentSpan));
  return Math.min(phaseCount - 1, Math.max(0, Math.floor(progress * phaseCount)));
}

/**
 * Resolves the active quote card for a slide (explicit custom quoteCard or sacredCitation).
 */
export function resolveSlideQuoteCard(
  slide: PresentationSlide,
  defaultAccentStyle: SlideQuoteAccentStyle = 'gold'
): SlideQuoteCard | null {
  if (slide.quoteCard?.text?.trim()) {
    return {
      text: slide.quoteCard.text.trim(),
      attribution: slide.quoteCard.attribution?.trim() || undefined,
      accentStyle: slide.quoteCard.accentStyle || defaultAccentStyle,
    };
  }
  if (slide.sacredCitation?.trim()) {
    return {
      text: slide.sacredCitation.trim(),
      attribution: undefined,
      accentStyle: defaultAccentStyle,
    };
  }
  return null;
}

/**
 * Renders a native, fully editable Custom Accent Quote Card onto a PowerPoint slide.
 * Works both as a sleek top banner on any slide and as a hero editorial card on `quote_spotlight` slides.
 */
export function addAccentQuoteCard(
  pptx: PptxGenJS,
  slide: PptxGenJS.Slide,
  quote: SlideQuoteCard,
  box: PptxRect,
  palette: PptxThemePalette,
  opts: {
    fontFace: string;
    isRtl: boolean;
    hero?: boolean;
    isAnswerSlide?: boolean;
  }
): void {
  const style: SlideQuoteAccentStyle = quote.accentStyle || 'gold';
  const darkCard = palette.darkContent && !opts.isAnswerSlide;

  const toneMap: Record<
    SlideQuoteAccentStyle,
    { fill: string; border: string; bar: string; text: string; quoteMark: string; attr: string }
  > = {
    gold: {
      fill: darkCard ? '1A2942' : palette.citationSurface,
      border: palette.accent,
      bar: palette.accent,
      text: darkCard ? 'FEF3C7' : palette.primary,
      quoteMark: palette.accent,
      attr: darkCard ? 'E5C67E' : '8B6720',
    },
    primary: {
      fill: darkCard ? '132645' : 'EEF3FA',
      border: palette.primary,
      bar: palette.primary,
      text: darkCard ? 'F1F5F9' : palette.primary,
      quoteMark: darkCard ? palette.accent : palette.primary,
      attr: darkCard ? 'CBD5E1' : '475569',
    },
    emerald: {
      fill: darkCard ? '0D2E29' : 'ECFDF5',
      border: palette.emerald,
      bar: palette.emerald,
      text: darkCard ? 'D1FAE5' : '064E3B',
      quoteMark: palette.emerald,
      attr: darkCard ? '6EE7B7' : '0F766E',
    },
  };

  const tone = toneMap[style] || toneMap.gold;

  // Outer elevated rounded card
  slide.addShape(pptx.ShapeType.roundRect, {
    x: box.x,
    y: box.y,
    w: box.w,
    h: box.h,
    rectRadius: opts.hero ? 0.14 : 0.1,
    fill: { color: tone.fill },
    line: { color: tone.border, width: opts.hero ? 1.8 : 1.5 },
  });

  // Start-edge thick accent spine (RTL: right side, LTR: left side)
  const barW = opts.hero ? 0.12 : 0.09;
  const barInsetY = opts.hero ? 0.18 : 0.11;
  slide.addShape(pptx.ShapeType.rect, {
    x: opts.isRtl ? box.x + box.w - barW - 0.12 : box.x + 0.12,
    y: box.y + barInsetY,
    w: barW,
    h: Math.max(0.4, box.h - barInsetY * 2),
    fill: { color: tone.bar },
    line: { color: tone.bar },
  });

  // Subtle mirror framing accent on opposite edge
  slide.addShape(pptx.ShapeType.rect, {
    x: opts.isRtl ? box.x + 0.12 : box.x + box.w - 0.16,
    y: box.y + barInsetY + 0.08,
    w: 0.04,
    h: Math.max(0.25, box.h - (barInsetY + 0.08) * 2),
    fill: { color: tone.bar },
    line: { color: tone.bar },
  });

  // Decorative quotation glyph
  const glyphW = opts.hero ? 0.65 : 0.45;
  const glyphX = opts.isRtl ? box.x + box.w - barW - 0.24 - glyphW : box.x + 0.24 + barW;
  slide.addText(opts.isRtl ? '«' : '“', {
    x: glyphX,
    y: box.y + (opts.hero ? 0.12 : 0.02),
    w: glyphW,
    h: opts.hero ? 0.7 : 0.48,
    fontFace: opts.fontFace,
    fontSize: opts.hero ? 36 : 24,
    bold: true,
    color: tone.quoteMark,
    align: 'center',
    valign: 'top',
  });

  const hasAttribution = Boolean(quote.attribution?.trim());
  const attrH = hasAttribution ? (opts.hero ? 0.36 : 0.26) : 0;
  const textInsetX = opts.hero ? 0.95 : 0.72;
  const textW = Math.max(2.0, box.w - textInsetX * 2);
  const textH = Math.max(0.45, box.h - attrH - (opts.hero ? 0.28 : 0.14));

  slide.addText(quote.text, {
    x: box.x + textInsetX,
    y: box.y + (opts.hero ? 0.16 : 0.07),
    w: textW,
    h: textH,
    fontFace: opts.fontFace,
    fontSize: opts.hero ? 19 : 14,
    bold: true,
    italic: !opts.isRtl,
    color: tone.text,
    align: 'center',
    valign: 'middle',
    rtlMode: opts.isRtl,
  });

  if (hasAttribution && quote.attribution) {
    slide.addText(`— ${quote.attribution.trim()}`, {
      x: box.x + textInsetX,
      y: box.y + box.h - attrH - (opts.hero ? 0.12 : 0.05),
      w: textW,
      h: attrH,
      fontFace: opts.fontFace,
      fontSize: opts.hero ? 12 : 10,
      bold: true,
      color: tone.attr,
      align: opts.isRtl ? 'left' : 'right',
      valign: 'middle',
      rtlMode: opts.isRtl,
    });
  }
}

/**
 * Renders a structured 2-column or 3-column editorial card layout using native PowerPoint shapes.
 * Supports automatic Heading: Body parsing, RTL right-to-left column flow, and crisp top accent bars.
 */
export function renderMultiColumnSlideBody(
  pptx: PptxGenJS,
  slide: PptxGenJS.Slide,
  bullets: string[],
  box: PptxRect,
  palette: PptxThemePalette,
  opts: {
    fontFace: string;
    bodyFontSize: number;
    isRtl: boolean;
    columnCount?: 2 | 3;
  }
): void {
  const items = bullets.filter((b) => Boolean(b && b.trim())).slice(0, 6);
  if (items.length === 0) return;

  const cols: 2 | 3 =
    opts.columnCount || (items.length === 3 || items.length === 6 ? 3 : 2);
  const rowsNeeded = Math.max(1, Math.ceil(items.length / cols));
  const gapX = cols === 3 ? 0.24 : 0.34;
  const gapY = rowsNeeded > 1 ? 0.2 : 0;
  const colW = (box.w - gapX * (cols - 1)) / cols;
  const cardH = Math.max(1.25, (box.h - gapY * (rowsNeeded - 1)) / rowsNeeded);
  const colAccents = palette.isKidsAudience
    ? palette.kidsStepAccents
    : [palette.primary, palette.accent, palette.emerald];
  const textAlign: 'right' | 'left' = opts.isRtl ? 'right' : 'left';

  items.forEach((rawText, idx) => {
    const row = Math.floor(idx / cols);
    const col = idx % cols;
    const visualCol = opts.isRtl ? cols - 1 - col : col;
    const x = box.x + visualCol * (colW + gapX);
    const y = box.y + row * (cardH + gapY);
    const cardAccent = colAccents[idx % colAccents.length];
    const parsed = splitColumnCardHeading(rawText);

    // Card surface
    slide.addShape(pptx.ShapeType.roundRect, {
      x,
      y,
      w: colW,
      h: cardH,
      rectRadius: 0.1,
      fill: { color: palette.contentCardSurface },
      line: { color: palette.contentCardBorder, width: 1.1 },
    });

    // Top color accent strip
    slide.addShape(pptx.ShapeType.rect, {
      x: x + 0.14,
      y: y + 0.08,
      w: colW - 0.28,
      h: 0.08,
      fill: { color: cardAccent },
      line: { color: cardAccent },
    });

    // Circular numbered emblem
    const badgeSize = rowsNeeded === 1 ? 0.48 : 0.4;
    const badgeX = opts.isRtl ? x + colW - badgeSize - 0.16 : x + 0.16;
    const badgeY = y + 0.24;
    slide.addShape(pptx.ShapeType.ellipse, {
      x: badgeX,
      y: badgeY,
      w: badgeSize,
      h: badgeSize,
      fill: { color: cardAccent },
      line: { color: cardAccent },
    });
    slide.addText(`0${idx + 1}`, {
      x: badgeX,
      y: badgeY,
      w: badgeSize,
      h: badgeSize,
      fontFace: 'Calibri',
      fontSize: rowsNeeded === 1 ? 12.5 : 11,
      bold: true,
      color: 'FFFFFF',
      align: 'center',
      valign: 'middle',
    });

    if (parsed.heading) {
      // Heading aligned beside badge + body paragraph underneath
      const headingX = opts.isRtl ? x + 0.16 : x + 0.26 + badgeSize;
      const headingW = colW - badgeSize - 0.42;
      slide.addText(parsed.heading, {
        x: headingX,
        y: badgeY,
        w: headingW,
        h: badgeSize + 0.06,
        fontFace: opts.fontFace,
        fontSize: cols === 3 ? opts.bodyFontSize - 0.8 : opts.bodyFontSize,
        bold: true,
        color: palette.darkContent ? 'FFFFFF' : palette.primary,
        align: textAlign,
        valign: 'middle',
        rtlMode: opts.isRtl,
      });

      const bodyY = badgeY + badgeSize + 0.12;
      slide.addText(parsed.body, {
        x: x + 0.18,
        y: bodyY,
        w: colW - 0.36,
        h: Math.max(0.55, cardH - (bodyY - y) - 0.14),
        fontFace: opts.fontFace,
        fontSize: cols === 3 ? opts.bodyFontSize - 1.5 : opts.bodyFontSize - 0.8,
        color: palette.contentTextCol,
        align: textAlign,
        valign: 'top',
        rtlMode: opts.isRtl,
      });
    } else if (rowsNeeded === 1) {
      // Single-row tall column card: badge on top, generous centered/aligned body below
      slide.addText(
        opts.isRtl ? `المحور ${idx + 1}` : `Key Point ${idx + 1}`,
        {
          x: opts.isRtl ? x + 0.16 : x + 0.26 + badgeSize,
          y: badgeY,
          w: colW - badgeSize - 0.42,
          h: badgeSize,
          fontFace: opts.fontFace,
          fontSize: 11.5,
          bold: true,
          color: cardAccent,
          align: textAlign,
          valign: 'middle',
          rtlMode: opts.isRtl,
        }
      );

      const bodyY = badgeY + badgeSize + 0.16;
      slide.addText(parsed.body, {
        x: x + 0.2,
        y: bodyY,
        w: colW - 0.4,
        h: Math.max(0.75, cardH - (bodyY - y) - 0.16),
        fontFace: opts.fontFace,
        fontSize: cols === 3 ? opts.bodyFontSize - 0.8 : opts.bodyFontSize,
        color: palette.contentTextCol,
        align: textAlign,
        valign: 'top',
        rtlMode: opts.isRtl,
      });
    } else {
      // Multi-row card: badge on start edge, text neatly alongside
      const textX = opts.isRtl ? x + 0.16 : x + 0.28 + badgeSize;
      const textW = colW - badgeSize - 0.44;
      slide.addText(parsed.body, {
        x: textX,
        y: y + 0.22,
        w: textW,
        h: cardH - 0.34,
        fontFace: opts.fontFace,
        fontSize: cols === 3 ? opts.bodyFontSize - 1.5 : opts.bodyFontSize - 0.8,
        color: palette.contentTextCol,
        align: textAlign,
        valign: 'middle',
        rtlMode: opts.isRtl,
      });
    }
  });
}

/**
 * Renders a full-slide Quote Spotlight layout: grand accent quote card + bottom reflection columns.
 */
export function renderQuoteSpotlightSlideBody(
  pptx: PptxGenJS,
  slide: PptxGenJS.Slide,
  quote: SlideQuoteCard,
  bullets: string[],
  box: PptxRect,
  palette: PptxThemePalette,
  opts: {
    fontFace: string;
    bodyFontSize: number;
    isRtl: boolean;
    isAnswerSlide?: boolean;
  }
): void {
  const reflections = bullets.filter((b) => Boolean(b && b.trim())).slice(0, 3);
  const hasReflections = reflections.length > 0;
  const quoteH = hasReflections ? Math.min(2.35, box.h * 0.52) : Math.min(3.4, box.h - 0.2);

  addAccentQuoteCard(
    pptx,
    slide,
    quote,
    { x: box.x, y: box.y, w: box.w, h: quoteH },
    palette,
    {
      fontFace: opts.fontFace,
      isRtl: opts.isRtl,
      hero: true,
      isAnswerSlide: opts.isAnswerSlide,
    }
  );

  if (hasReflections) {
    const reflY = box.y + quoteH + 0.22;
    const reflH = Math.max(1.25, box.h - quoteH - 0.22);
    const cols: 2 | 3 = reflections.length === 3 ? 3 : 2;
    renderMultiColumnSlideBody(
      pptx,
      slide,
      reflections,
      { x: box.x, y: reflY, w: box.w, h: reflH },
      palette,
      {
        fontFace: opts.fontFace,
        bodyFontSize: opts.bodyFontSize - 0.5,
        isRtl: opts.isRtl,
        columnCount: cols,
      }
    );
  }
}

/**
 * Renders a dedicated full-slide Structured Lesson Timeline Infographic:
 * - Top proportional time-distribution bar showing exact minute breakdown
 * - Central horizontal timeline spine with numbered milestone nodes
 * - Structured vertical phase cards with duration badges, summaries, and strategies
 */
export function renderTimelineInfographicSlideBody(
  pptx: PptxGenJS,
  slide: PptxGenJS.Slide,
  phases: ResolvedTimelinePhase[],
  box: PptxRect,
  palette: PptxThemePalette,
  opts: {
    fontFace: string;
    bodyFontSize: number;
    isRtl: boolean;
  }
): void {
  const items = phases.slice(0, 5);
  if (items.length === 0) return;

  const totalMinutes = items.reduce((sum, p) => sum + Math.max(1, p.minutes), 0);
  const phaseColors = palette.isKidsAudience
    ? palette.kidsStepAccents
    : [palette.primary, palette.accent, palette.emerald, '2563EB', '9A6B16'];
  const textAlign: 'right' | 'left' = opts.isRtl ? 'right' : 'left';

  // 1. Top Proportional Time Allocation Bar
  const barY = box.y;
  const barH = 0.42;
  const labelW = 1.9;
  const trackX = opts.isRtl ? box.x : box.x + labelW + 0.14;
  const trackW = box.w - labelW - 0.14;

  slide.addShape(pptx.ShapeType.roundRect, {
    x: opts.isRtl ? box.x + box.w - labelW : box.x,
    y: barY,
    w: labelW,
    h: barH,
    rectRadius: 0.08,
    fill: { color: palette.primary },
    line: { color: palette.primary },
  });

  slide.addText(
    opts.isRtl ? `المدة: ${totalMinutes} دقيقة` : `Total: ${totalMinutes} min`,
    {
      x: opts.isRtl ? box.x + box.w - labelW : box.x,
      y: barY,
      w: labelW,
      h: barH,
      fontFace: opts.fontFace,
      fontSize: 11.5,
      bold: true,
      color: 'FFFFFF',
      align: 'center',
      valign: 'middle',
      rtlMode: opts.isRtl,
    }
  );

  let cursorX = opts.isRtl ? trackX + trackW : trackX;
  const segGap = 0.05;
  const usableTrackW = trackW - segGap * Math.max(0, items.length - 1);

  items.forEach((ph, idx) => {
    const segW = Math.max(0.6, (ph.minutes / totalMinutes) * usableTrackW);
    const segX = opts.isRtl ? cursorX - segW : cursorX;
    const color = phaseColors[idx % phaseColors.length];

    slide.addShape(pptx.ShapeType.roundRect, {
      x: segX,
      y: barY + 0.03,
      w: segW,
      h: barH - 0.06,
      rectRadius: 0.06,
      fill: { color },
      line: { color },
    });

    slide.addText(`${ph.minutes}${opts.isRtl ? 'د' : 'm'}`, {
      x: segX,
      y: barY + 0.03,
      w: segW,
      h: barH - 0.06,
      fontFace: 'Calibri',
      fontSize: 10.5,
      bold: true,
      color: 'FFFFFF',
      align: 'center',
      valign: 'middle',
    });

    cursorX = opts.isRtl ? segX - segGap : segX + segW + segGap;
  });

  // 2. Central Horizontal Timeline Spine & Numbered Milestone Nodes
  const spineY = barY + barH + 0.46;
  const count = items.length;
  const cardGap = count >= 5 ? 0.16 : 0.24;
  const cardW = (box.w - cardGap * (count - 1)) / count;
  const nodeSize = 0.56;

  // Spine connecting first center to last center
  const firstCenter = box.x + cardW / 2;
  const lastCenter = box.x + box.w - cardW / 2;
  if (lastCenter > firstCenter) {
    slide.addShape(pptx.ShapeType.line, {
      x: firstCenter,
      y: spineY,
      w: lastCenter - firstCenter,
      h: 0,
      line: { color: palette.accent, width: 2.5 },
    });
  }

  // 3. Milestone Nodes + Vertical Stems + Structured Phase Cards
  const cardY = spineY + 0.48;
  const cardH = Math.max(1.85, box.y + box.h - cardY);

  items.forEach((ph, idx) => {
    const visualIdx = opts.isRtl ? count - 1 - idx : idx;
    const x = box.x + visualIdx * (cardW + cardGap);
    const centerX = x + cardW / 2;
    const color = phaseColors[idx % phaseColors.length];

    // Vertical connector stem from node to card
    slide.addShape(pptx.ShapeType.line, {
      x: centerX,
      y: spineY + nodeSize / 2,
      w: 0,
      h: cardY - (spineY + nodeSize / 2),
      line: { color, width: 1.5 },
    });

    // Milestone circle node
    slide.addShape(pptx.ShapeType.ellipse, {
      x: centerX - nodeSize / 2,
      y: spineY - nodeSize / 2,
      w: nodeSize,
      h: nodeSize,
      fill: { color },
      line: { color: 'FFFFFF', width: 2 },
    });

    slide.addText(`${idx + 1}`, {
      x: centerX - nodeSize / 2,
      y: spineY - nodeSize / 2,
      w: nodeSize,
      h: nodeSize,
      fontFace: 'Calibri',
      fontSize: 14,
      bold: true,
      color: 'FFFFFF',
      align: 'center',
      valign: 'middle',
    });

    // Phase Card
    slide.addShape(pptx.ShapeType.roundRect, {
      x,
      y: cardY,
      w: cardW,
      h: cardH,
      rectRadius: 0.1,
      fill: { color: palette.contentCardSurface },
      line: { color, width: 1.3 },
    });

    // Top phase color bar
    slide.addShape(pptx.ShapeType.rect, {
      x: x + 0.1,
      y: cardY + 0.08,
      w: cardW - 0.2,
      h: 0.07,
      fill: { color },
      line: { color },
    });

    // Duration pill
    slide.addShape(pptx.ShapeType.roundRect, {
      x: x + cardW / 2 - 0.52,
      y: cardY + 0.22,
      w: 1.04,
      h: 0.28,
      rectRadius: 0.14,
      fill: { color: palette.darkContent ? '1E293B' : 'FFFFFF' },
      line: { color, width: 0.9 },
    });
    slide.addText(`${ph.minutes} ${opts.isRtl ? 'دقائق' : 'min'}`, {
      x: x + cardW / 2 - 0.52,
      y: cardY + 0.22,
      w: 1.04,
      h: 0.28,
      fontFace: opts.fontFace,
      fontSize: 9.5,
      bold: true,
      color: palette.darkContent ? 'F8FAFC' : color,
      align: 'center',
      valign: 'middle',
      rtlMode: opts.isRtl,
    });

    // Phase Title
    slide.addText(ph.label, {
      x: x + 0.12,
      y: cardY + 0.56,
      w: cardW - 0.24,
      h: 0.44,
      fontFace: opts.fontFace,
      fontSize: count >= 5 ? 11 : 12.5,
      bold: true,
      color: palette.darkContent ? 'FFFFFF' : palette.primary,
      align: 'center',
      valign: 'middle',
      rtlMode: opts.isRtl,
    });

    // Phase Summary
    const strategyH = ph.strategy ? 0.34 : 0;
    const summaryH = Math.max(0.55, cardH - 1.12 - strategyH);
    slide.addText(ph.summary || ph.label, {
      x: x + 0.12,
      y: cardY + 1.04,
      w: cardW - 0.24,
      h: summaryH,
      fontFace: opts.fontFace,
      fontSize: count >= 5 ? 9.5 : 10.5,
      color: palette.contentTextCol,
      align: textAlign,
      valign: 'top',
      rtlMode: opts.isRtl,
    });

    // Optional Strategy Footer
    if (ph.strategy) {
      slide.addText(
        `${opts.isRtl ? 'الاستراتيجية: ' : 'Method: '}${ph.strategy}`.slice(0, 34),
        {
          x: x + 0.1,
          y: cardY + cardH - 0.34,
          w: cardW - 0.2,
          h: 0.26,
          fontFace: opts.fontFace,
          fontSize: 8.8,
          bold: true,
          color: palette.darkContent ? palette.accent : palette.contentMutedText,
          align: 'center',
          valign: 'middle',
          rtlMode: opts.isRtl,
        }
      );
    }
  });
}

/**
 * Renders a compact, proportional Structured Lesson Timeline Infographic Ribbon
 * across the bottom of ALL content slides (y = 6.26, h = 0.48), highlighting
 * the active lesson phase so students and teachers always see lesson pacing.
 */
export function addSlideTimelineRibbon(
  pptx: PptxGenJS,
  slide: PptxGenJS.Slide,
  phases: ResolvedTimelinePhase[],
  activePhaseIdx: number,
  palette: PptxThemePalette,
  opts: {
    fontFace: string;
    isRtl: boolean;
    isAnswerSlide?: boolean;
  }
): void {
  const items = phases.slice(0, 5);
  if (items.length < 2) return;

  const ribbonX = 0.75;
  const ribbonY = 6.26;
  const ribbonW = 11.83;
  const ribbonH = 0.46;
  const dark = palette.darkContent && !opts.isAnswerSlide;

  // Container strip
  slide.addShape(pptx.ShapeType.roundRect, {
    x: ribbonX,
    y: ribbonY,
    w: ribbonW,
    h: ribbonH,
    rectRadius: 0.08,
    fill: { color: dark ? '0F1D36' : opts.isAnswerSlide ? 'ECFDF5' : 'F8FAFC' },
    line: { color: dark ? '243656' : opts.isAnswerSlide ? 'A7F3D0' : 'DCE3EE', width: 0.9 },
  });

  // Compact title tag on start edge
  const tagW = 1.68;
  const tagX = opts.isRtl ? ribbonX + ribbonW - tagW - 0.08 : ribbonX + 0.08;
  const totalMin = items.reduce((s, p) => s + p.minutes, 0);

  slide.addShape(pptx.ShapeType.roundRect, {
    x: tagX,
    y: ribbonY + 0.07,
    w: tagW,
    h: ribbonH - 0.14,
    rectRadius: 0.06,
    fill: { color: opts.isAnswerSlide ? palette.emerald : palette.primary },
    line: { color: opts.isAnswerSlide ? palette.emerald : palette.primary },
  });

  slide.addText(
    opts.isRtl ? `المسار الزمني · ${totalMin}د` : `Timeline · ${totalMin}m`,
    {
      x: tagX,
      y: ribbonY + 0.07,
      w: tagW,
      h: ribbonH - 0.14,
      fontFace: opts.fontFace,
      fontSize: 8.8,
      bold: true,
      color: 'FFFFFF',
      align: 'center',
      valign: 'middle',
      rtlMode: opts.isRtl,
    }
  );

  // Horizontal phase milestones across the rest of the strip
  const phasesAreaX = opts.isRtl ? ribbonX + 0.14 : ribbonX + tagW + 0.22;
  const phasesAreaW = ribbonW - tagW - 0.36;
  const count = items.length;
  const segGap = 0.1;
  const segW = (phasesAreaW - segGap * (count - 1)) / count;

  items.forEach((ph, idx) => {
    const visualIdx = opts.isRtl ? count - 1 - idx : idx;
    const sx = phasesAreaX + visualIdx * (segW + segGap);
    const isActive = idx === activePhaseIdx;
    const isDone = idx < activePhaseIdx;
    const nodeColor = isActive
      ? palette.accent
      : isDone
      ? opts.isAnswerSlide
        ? palette.emerald
        : palette.primary
      : dark
      ? '334155'
      : 'CBD5E1';

    // Active highlight capsule
    if (isActive) {
      slide.addShape(pptx.ShapeType.roundRect, {
        x: sx,
        y: ribbonY + 0.06,
        w: segW,
        h: ribbonH - 0.12,
        rectRadius: 0.06,
        fill: { color: dark ? '1E3357' : 'FFF8E6' },
        line: { color: palette.accent, width: 1 },
      });
    }

    // Small numbered dot
    const dotSize = 0.22;
    const dotX = opts.isRtl ? sx + segW - dotSize - 0.07 : sx + 0.07;
    const dotY = ribbonY + (ribbonH - dotSize) / 2;
    slide.addShape(pptx.ShapeType.ellipse, {
      x: dotX,
      y: dotY,
      w: dotSize,
      h: dotSize,
      fill: { color: nodeColor },
      line: { color: nodeColor },
    });
    slide.addText(`${idx + 1}`, {
      x: dotX,
      y: dotY,
      w: dotSize,
      h: dotSize,
      fontFace: 'Calibri',
      fontSize: 8,
      bold: true,
      color: isActive ? '0B1F3A' : 'FFFFFF',
      align: 'center',
      valign: 'middle',
    });

    // Phase label + minutes
    const labelText = `${ph.label.slice(0, 16)} (${ph.minutes}${opts.isRtl ? 'د' : 'm'})`;
    const lblX = opts.isRtl ? sx + 0.05 : sx + dotSize + 0.12;
    const lblW = Math.max(0.4, segW - dotSize - 0.18);
    slide.addText(labelText, {
      x: lblX,
      y: ribbonY + 0.05,
      w: lblW,
      h: ribbonH - 0.1,
      fontFace: opts.fontFace,
      fontSize: 8.5,
      bold: isActive,
      color: isActive
        ? dark
          ? 'FDE68A'
          : palette.primary
        : dark
        ? '94A3B8'
        : palette.contentMutedText,
      align: opts.isRtl ? 'right' : 'left',
      valign: 'middle',
      rtlMode: opts.isRtl,
    });
  });
}

// ============================================================================
// SMART DECK ARCHITECTURE: TEXT-FIT, AUTO-SPLIT, CHOREOGRAPHY & DIVIDERS
// ============================================================================

/**
 * Arabic-aware adaptive font size estimator.
 * Estimates wrapped line count across bullets/paragraphs and smoothly scales
 * font size down within [minPt, basePt] so text never overflows PowerPoint cards.
 */
export function computeAdaptiveArabicFontSize(
  texts: string[],
  basePt: number,
  minPt = 10.5,
  maxCharsPerLine = 52,
  maxLines = 11
): number {
  const clean = texts.map((t) => (t || '').trim()).filter(Boolean);
  if (clean.length === 0) return basePt;

  const estimatedLines = clean.reduce((sum, item) => {
    const chars = item.length;
    const linesForItem = Math.max(1, Math.ceil(chars / Math.max(18, maxCharsPerLine)));
    return sum + linesForItem;
  }, 0);

  if (estimatedLines <= maxLines) return basePt;
  const overflowRatio = maxLines / estimatedLines;
  const scaled = Math.round(basePt * Math.sqrt(overflowRatio) * 2) / 2;
  return Math.max(minPt, Math.min(basePt, scaled));
}

/**
 * Automatically splits overly dense content slides (>6 bullets OR >680 characters across >=4 bullets)
 * into two clean continuation slides so each slide stays spacious and readable on classroom projectors.
 */
export function autoSplitDenseSlides(
  slides: PresentationSlide[],
  isRtl: boolean
): PresentationSlide[] {
  const result: PresentationSlide[] = [];
  const skipLayouts = new Set([
    'cover',
    'section_divider',
    'timeline_infographic',
    'table',
    'quiz',
    'answer_feedback',
    'quote_spotlight',
  ]);

  for (const slide of slides) {
    const bullets = (slide.bullets || []).filter((b) => Boolean(b && b.trim()));
    const totalChars = bullets.reduce((acc, b) => acc + b.length, 0);
    const shouldSplit =
      !skipLayouts.has(slide.layout) &&
      !slide.tableData?.headers?.length &&
      !slide.chartData?.labels?.length &&
      (bullets.length > 6 || (bullets.length >= 4 && totalChars > 680));

    if (!shouldSplit) {
      result.push(slide);
      continue;
    }

    const mid = Math.ceil(bullets.length / 2);
    const part1 = bullets.slice(0, mid);
    const part2 = bullets.slice(mid);
    const suffix1 = isRtl ? ' (1/2)' : ' (1/2)';
    const suffix2 = isRtl ? ' (2/2)' : ' (2/2)';

    result.push({
      ...slide,
      title: slide.title.includes('(1/2)') ? slide.title : `${slide.title}${suffix1}`,
      bullets: part1,
    });
    result.push({
      ...slide,
      id: `${slide.id}_part2`,
      title: slide.title.includes('(2/2)') ? slide.title : `${slide.title}${suffix2}`,
      bullets: part2,
      sacredCitation: undefined,
      quoteCard: undefined,
    });
  }

  return result;
}

/**
 * Prevents monotonous back-to-back identical content slides by rotating
 * native visual infographic layouts (diagram_flow, comparison_vs, kpi_spotlight,
 * bloom_ladder, multi_column) whenever slide content naturally fits.
 */
export function choreographSlideLayouts(slides: PresentationSlide[]): PresentationSlide[] {
  const protectedLayouts = new Set([
    'cover',
    'warmup',
    'objectives',
    'quiz',
    'answer_feedback',
    'table',
    'timeline_infographic',
    'quote_spotlight',
    'section_divider',
    'assessment',
    'summary',
  ]);

  const compareRegex = /(مقارنة|الفرق|مقابل|بين|إيجابيات|سلبيات|vs\.?|versus|compare|difference)/i;
  const bloomRegex = /(بلوم|مهارات التفكير|التدرج|مستويات|تحليل|تطبيق|تقويم|ابتكار|bloom|ladder|levels)/i;
  const pillarsRegex = /(أركان|أصول|دعائم|أسس|مقومات|شواهد|أدلة|مرتكزات|pillars|foundations|evidence)/i;
  const causeEffectRegex = /(سبب|أسباب|أثر|آثار|ثمار|نتائج|عواقب|العلّة|العلة|cause|effect|impact|outcomes)/i;
  const arcRegex = /(تسلسل|مسار الدرس|رحلة التعلم|مراحل الحصة|التسلسل التربوي|learning journey|pedagogical sequence)/i;
  const processRegex = /(خطوات|مراحل|كيف|آلية|طريقة|شروط|steps|process|stages|sequence)/i;

  const rotationPool: PresentationSlide['layout'][] = [
    'evidence_pillars',
    'pedagogical_arc',
    'cause_effect',
    'diagram_flow',
    'kpi_spotlight',
    'multi_column',
    'bloom_ladder',
  ];
  let rotationCursor = 0;

  return slides.map((slide, idx) => {
    if (idx === 0 || protectedLayouts.has(slide.layout)) return slide;
    if (slide.tableData?.headers?.length || slide.chartData?.labels?.length) return slide;
    // Respect explicit advanced layouts already chosen by user/AI
    if (
      slide.layout === 'comparison_vs' ||
      slide.layout === 'kpi_spotlight' ||
      slide.layout === 'bloom_ladder' ||
      slide.layout === 'diagram_flow' ||
      slide.layout === 'pedagogical_arc' ||
      slide.layout === 'evidence_pillars' ||
      slide.layout === 'cause_effect'
    ) {
      return slide;
    }

    const bullets = (slide.bullets || []).filter((b) => Boolean(b && b.trim()));
    if (bullets.length < 2) return slide;

    const combinedText = `${slide.title} ${slide.subtitle || ''} ${bullets.join(' ')}`;

    if (compareRegex.test(combinedText) && bullets.length >= 2) {
      return { ...slide, layout: 'comparison_vs' };
    }
    if (causeEffectRegex.test(combinedText) && bullets.length >= 2) {
      return { ...slide, layout: 'cause_effect' };
    }
    if (pillarsRegex.test(combinedText) && bullets.length >= 3 && bullets.length <= 5) {
      return { ...slide, layout: 'evidence_pillars' };
    }
    if (arcRegex.test(combinedText) && bullets.length >= 3 && bullets.length <= 5) {
      return { ...slide, layout: 'pedagogical_arc' };
    }
    if (bloomRegex.test(combinedText) && bullets.length >= 3) {
      return { ...slide, layout: 'bloom_ladder' };
    }
    if (processRegex.test(combinedText) && bullets.length >= 3 && bullets.length <= 5) {
      return { ...slide, layout: 'diagram_flow' };
    }

    // Break consecutive identical 'content_split' or 'cards_grid' slides
    const prevLayout = idx > 0 ? slides[idx - 1].layout : null;
    if (
      (slide.layout === 'content_split' || slide.layout === 'cards_grid') &&
      prevLayout === slide.layout &&
      !slide.imageUrl &&
      !slide.imageDataUrl &&
      bullets.length >= 3
    ) {
      const nextLayout = rotationPool[rotationCursor % rotationPool.length];
      rotationCursor += 1;
      return { ...slide, layout: nextLayout };
    }

    return slide;
  });
}

/**
 * Inserts sleek executive Section Divider slides before major pedagogical transitions
 * (Core Concepts, Active Classroom Practice, Assessment & Closing) for decks with >=6 slides.
 */
export function injectSectionDividerSlides(
  slides: PresentationSlide[],
  isRtl: boolean
): PresentationSlide[] {
  if (slides.length < 6) return slides;
  if (slides.some((s) => s.layout === 'section_divider')) return slides;

  const result: PresentationSlide[] = [];
  let insertedCore = false;
  let insertedActivity = false;
  let insertedClosing = false;

  slides.forEach((s, idx) => {
    const isCoreStart =
      idx >= 2 &&
      !insertedCore &&
      (s.layout === 'content_split' ||
        s.layout === 'cards_grid' ||
        s.layout === 'diagram_flow' ||
        s.layout === 'comparison_vs' ||
        s.layout === 'kpi_spotlight' ||
        s.layout === 'pedagogical_arc' ||
        s.layout === 'evidence_pillars' ||
        s.layout === 'cause_effect' ||
        s.layout === 'multi_column');

    const isActivityStart =
      idx >= 3 &&
      !insertedActivity &&
      (s.layout === 'activity' || s.slideRole === 'inquiry_activity');

    const isClosingStart =
      idx >= 4 &&
      !insertedClosing &&
      (s.layout === 'assessment' ||
        s.layout === 'summary' ||
        s.slideRole === 'closing_question' ||
        s.slideRole === 'summary');

    if (isCoreStart) {
      insertedCore = true;
      result.push({
        id: `divider_core_${idx}`,
        slideNumber: result.length + 1,
        layout: 'section_divider',
        title: isRtl ? 'المحور الأول: بناء المفاهيم الأساسية' : 'Section 01: Core Lesson Concepts',
        subtitle: isRtl
          ? 'استكشاف الأفكار الرئيسة والشواهد والتطبيقات التربوية'
          : 'Exploring foundational ideas, evidence, and key insights',
        bullets: [],
        speakerNotes: isRtl ? 'انتقال تمهيدي إلى قلب مفاهيم الدرس.' : 'Transition into core lesson concepts.',
        visualSuggestion: 'Section Divider',
        origin: 'ai_suggestion',
      });
    } else if (isActivityStart) {
      insertedActivity = true;
      result.push({
        id: `divider_activity_${idx}`,
        slideNumber: result.length + 1,
        layout: 'section_divider',
        title: isRtl ? 'المحور الثاني: التفاعل والتطبيق الصفي' : 'Section 02: Active Practice & Inquiry',
        subtitle: isRtl
          ? 'أنشطة صفية استقصائية وتعاونية لترسيخ الفهم'
          : 'Collaborative classroom tasks and applied discovery',
        bullets: [],
        speakerNotes: isRtl ? 'تهيئة الطلبة للانتقال إلى النشاط الصفي.' : 'Prepare students for active practice.',
        visualSuggestion: 'Section Divider',
        origin: 'ai_suggestion',
      });
    } else if (isClosingStart) {
      insertedClosing = true;
      result.push({
        id: `divider_closing_${idx}`,
        slideNumber: result.length + 1,
        layout: 'section_divider',
        title: isRtl ? 'المحور الختامي: الخلاصة والتقويم' : 'Final Section: Summary & Assessment',
        subtitle: isRtl
          ? 'تثبيت المخرجات، الربط بالحياة، وقياس الفهم'
          : 'Consolidating takeaways, real-life connections, and reflection',
        bullets: [],
        speakerNotes: isRtl ? 'ختام الدرس وقياس تحقق الأهداف.' : 'Wrap up and check understanding.',
        visualSuggestion: 'Section Divider',
        origin: 'ai_suggestion',
      });
    }

    result.push({ ...s, slideNumber: result.length + 1 });
  });

  return result;
}

// ============================================================================
// 5 NATIVE EDITABLE VECTOR INFOGRAPHIC SLIDE RENDERERS
// ============================================================================

/**
 * 1. Executive Section Divider Slide (Full-bleed high-contrast chapter card).
 */
export function renderSectionDividerSlide(
  pptx: PptxGenJS,
  slide: PptxGenJS.Slide,
  s: PresentationSlide,
  sectionNum: number,
  palette: PptxThemePalette,
  opts: {
    fontFace: string;
    isRtl: boolean;
    schoolLabel: string;
  }
): void {
  slide.background = { color: palette.primary };

  // Architectural side accent bar
  slide.addShape(pptx.ShapeType.rect, {
    x: opts.isRtl ? 12.65 : 0.45,
    y: 0.75,
    w: 0.22,
    h: 5.95,
    fill: { color: palette.accent },
    line: { color: palette.accent },
  });

  // Subtle decorative geometric accent block
  slide.addShape(pptx.ShapeType.roundRect, {
    x: opts.isRtl ? 0.65 : 9.45,
    y: 1.15,
    w: 3.15,
    h: 3.15,
    rectRadius: 0.2,
    fill: { color: '152E52' },
    line: { color: palette.accent, width: 1.5 },
  });

  // Giant Section Number inside architectural emblem
  slide.addText(`0${sectionNum}`, {
    x: opts.isRtl ? 0.65 : 9.45,
    y: 1.35,
    w: 3.15,
    h: 2.75,
    fontFace: 'Calibri',
    fontSize: 82,
    bold: true,
    color: palette.accent,
    align: 'center',
    valign: 'middle',
  });

  const textX = opts.isRtl ? 4.2 : 1.05;
  const textW = 8.0;
  const textAlign: 'right' | 'left' = opts.isRtl ? 'right' : 'left';

  slide.addText(
    opts.isRtl ? `محطة انتقالية · 0${sectionNum}` : `CHAPTER 0${sectionNum}`,
    {
      x: textX,
      y: 1.65,
      w: textW,
      h: 0.45,
      fontFace: opts.fontFace,
      fontSize: 14,
      bold: true,
      color: palette.accent,
      align: textAlign,
      rtlMode: opts.isRtl,
    }
  );

  slide.addText(s.title, {
    x: textX,
    y: 2.25,
    w: textW,
    h: 1.65,
    fontFace: opts.fontFace,
    fontSize: 34,
    bold: true,
    color: 'FFFFFF',
    align: textAlign,
    valign: 'middle',
    rtlMode: opts.isRtl,
  });

  slide.addShape(pptx.ShapeType.rect, {
    x: opts.isRtl ? textX + textW - 2.4 : textX,
    y: 4.05,
    w: 2.4,
    h: 0.08,
    fill: { color: palette.accent },
    line: { color: palette.accent },
  });

  if (s.subtitle?.trim()) {
    slide.addText(s.subtitle.trim(), {
      x: textX,
      y: 4.35,
      w: textW,
      h: 1.0,
      fontFace: opts.fontFace,
      fontSize: 16.5,
      color: 'D6DFEC',
      align: textAlign,
      valign: 'top',
      rtlMode: opts.isRtl,
    });
  }

  slide.addText(opts.schoolLabel, {
    x: 0.85,
    y: 6.72,
    w: 11.6,
    h: 0.36,
    fontFace: opts.fontFace,
    fontSize: 10.5,
    color: '94A3B8',
    align: textAlign,
    rtlMode: opts.isRtl,
  });
}

/**
 * 2. Native Process Chevron / Connected Step Flow (`diagram_flow`) — 100% Editable Shapes.
 */
export function renderNativeProcessStepsSlide(
  pptx: PptxGenJS,
  slide: PptxGenJS.Slide,
  bullets: string[],
  box: PptxRect,
  palette: PptxThemePalette,
  opts: {
    fontFace: string;
    bodyFontSize: number;
    isRtl: boolean;
  }
): void {
  const items = bullets.filter((b) => Boolean(b && b.trim())).slice(0, 5);
  if (items.length === 0) return;

  const count = items.length;
  const arrowGap = 0.24;
  const stepW = (box.w - arrowGap * (count - 1)) / count;
  const headerH = 0.64;
  const cardTop = box.y + headerH + 0.16;
  const cardH = Math.max(1.85, box.h - headerH - 0.16);
  const stepColors = palette.isKidsAudience
    ? palette.kidsStepAccents
    : [palette.primary, palette.accent, palette.emerald, '2563EB', '9A6B16'];
  const adaptedFont = computeAdaptiveArabicFontSize(items, opts.bodyFontSize - 0.8, 10.5, count >= 4 ? 26 : 36, 9);

  items.forEach((raw, idx) => {
    const visualIdx = opts.isRtl ? count - 1 - idx : idx;
    const x = box.x + visualIdx * (stepW + arrowGap);
    const color = stepColors[idx % stepColors.length];
    const parsed = splitColumnCardHeading(raw);

    // Top Chevron Header Block
    slide.addShape(pptx.ShapeType.roundRect, {
      x,
      y: box.y,
      w: stepW,
      h: headerH,
      rectRadius: 0.1,
      fill: { color },
      line: { color },
    });

    slide.addText(
      parsed.heading ? `${idx + 1}. ${parsed.heading.slice(0, 22)}` : `${opts.isRtl ? 'الخطوة' : 'Step'} ${idx + 1}`,
      {
        x: x + 0.08,
        y: box.y + 0.04,
        w: stepW - 0.16,
        h: headerH - 0.08,
        fontFace: opts.fontFace,
        fontSize: count >= 5 ? 11 : 12.5,
        bold: true,
        color: 'FFFFFF',
        align: 'center',
        valign: 'middle',
        rtlMode: opts.isRtl,
      }
    );

    // Directional Connector Arrow between steps
    if (idx < count - 1) {
      const arrowX = opts.isRtl ? x - arrowGap + 0.02 : x + stepW + 0.02;
      slide.addText(opts.isRtl ? '◀' : '▶', {
        x: arrowX,
        y: box.y + 0.1,
        w: arrowGap - 0.04,
        h: headerH - 0.2,
        fontFace: 'Calibri',
        fontSize: 13,
        bold: true,
        color: palette.accent,
        align: 'center',
        valign: 'middle',
      });
    }

    // Step Content Card underneath
    slide.addShape(pptx.ShapeType.roundRect, {
      x,
      y: cardTop,
      w: stepW,
      h: cardH,
      rectRadius: 0.1,
      fill: { color: palette.contentCardSurface },
      line: { color, width: 1.2 },
    });

    slide.addText(parsed.body, {
      x: x + 0.14,
      y: cardTop + 0.18,
      w: stepW - 0.28,
      h: cardH - 0.36,
      fontFace: opts.fontFace,
      fontSize: adaptedFont,
      color: palette.contentTextCol,
      align: opts.isRtl ? 'right' : 'left',
      valign: 'top',
      rtlMode: opts.isRtl,
    });
  });
}

/**
 * 3. Native Dual-Column VS Comparison Infographic (`comparison_vs`) — 100% Editable Shapes.
 */
export function renderNativeComparisonVsSlide(
  pptx: PptxGenJS,
  slide: PptxGenJS.Slide,
  bullets: string[],
  box: PptxRect,
  palette: PptxThemePalette,
  opts: {
    fontFace: string;
    bodyFontSize: number;
    isRtl: boolean;
  }
): void {
  const items = bullets.filter((b) => Boolean(b && b.trim())).slice(0, 6);
  if (items.length === 0) return;

  const mid = Math.ceil(items.length / 2);
  const sideA = items.slice(0, mid);
  const sideB = items.slice(mid);

  const centerGap = 0.72;
  const colW = (box.w - centerGap) / 2;
  const rightColX = box.x + colW + centerGap;
  const leftColX = box.x;
  const firstX = opts.isRtl ? rightColX : leftColX;
  const secondX = opts.isRtl ? leftColX : rightColX;
  const adaptedFont = computeAdaptiveArabicFontSize(items, opts.bodyFontSize - 0.5, 10.5, 40, 10);

  const firstParsed0 = splitColumnCardHeading(sideA[0] || '');
  const secondParsed0 = splitColumnCardHeading(sideB[0] || '');
  const headerA = firstParsed0.heading || (opts.isRtl ? 'المحور الأول' : 'Side A');
  const headerB = secondParsed0.heading || (opts.isRtl ? 'المحور الثاني' : 'Side B');

  const drawSidePanel = (x: number, headerText: string, panelColor: string, sideItems: string[]) => {
    // Card background
    slide.addShape(pptx.ShapeType.roundRect, {
      x,
      y: box.y,
      w: colW,
      h: box.h,
      rectRadius: 0.12,
      fill: { color: palette.contentCardSurface },
      line: { color: panelColor, width: 1.5 },
    });

    // Header band
    const hdrH = 0.62;
    slide.addShape(pptx.ShapeType.roundRect, {
      x: x + 0.08,
      y: box.y + 0.08,
      w: colW - 0.16,
      h: hdrH,
      rectRadius: 0.09,
      fill: { color: panelColor },
      line: { color: panelColor },
    });

    slide.addText(headerText, {
      x: x + 0.16,
      y: box.y + 0.1,
      w: colW - 0.32,
      h: hdrH - 0.04,
      fontFace: opts.fontFace,
      fontSize: 14.5,
      bold: true,
      color: 'FFFFFF',
      align: 'center',
      valign: 'middle',
      rtlMode: opts.isRtl,
    });

    const bodyY = box.y + hdrH + 0.24;
    const bodyH = Math.max(1.2, box.h - hdrH - 0.36);
    const listItems = sideItems.length > 0 ? sideItems : [opts.isRtl ? 'أضف نقاط المقارنة هنا' : 'Add comparison points'];
    const rowGap = 0.12;
    const rowH = Math.min(1.05, (bodyH - rowGap * Math.max(0, listItems.length - 1)) / Math.max(1, listItems.length));

    listItems.forEach((raw, rIdx) => {
      const ry = bodyY + rIdx * (rowH + rowGap);
      slide.addShape(pptx.ShapeType.roundRect, {
        x: x + 0.16,
        y: ry,
        w: colW - 0.32,
        h: rowH,
        rectRadius: 0.07,
        fill: { color: palette.darkContent ? '1A2942' : 'FFFFFF' },
        line: { color: palette.contentCardBorder, width: 0.9 },
      });

      slide.addText(raw, {
        x: x + 0.28,
        y: ry + 0.05,
        w: colW - 0.56,
        h: rowH - 0.1,
        fontFace: opts.fontFace,
        fontSize: adaptedFont,
        color: palette.contentTextCol,
        align: opts.isRtl ? 'right' : 'left',
        valign: 'middle',
        rtlMode: opts.isRtl,
      });
    });
  };

  drawSidePanel(firstX, headerA, palette.primary, sideA);
  drawSidePanel(secondX, headerB, palette.emerald, sideB);

  // Central VS Emblem Badge
  const vsSize = 0.68;
  const vsX = box.x + colW + (centerGap - vsSize) / 2;
  const vsY = box.y + box.h / 2 - vsSize / 2;
  slide.addShape(pptx.ShapeType.ellipse, {
    x: vsX,
    y: vsY,
    w: vsSize,
    h: vsSize,
    fill: { color: palette.accent },
    line: { color: 'FFFFFF', width: 2 },
  });
  slide.addText(opts.isRtl ? 'مقابل' : 'VS', {
    x: vsX,
    y: vsY,
    w: vsSize,
    h: vsSize,
    fontFace: opts.fontFace,
    fontSize: opts.isRtl ? 11.5 : 14,
    bold: true,
    color: '0B1F3A',
    align: 'center',
    valign: 'middle',
  });
}

/**
 * 4. Native KPI / Key Highlight Spotlight Cards (`kpi_spotlight`) — 100% Editable Shapes.
 */
export function renderNativeKpiCardsSlide(
  pptx: PptxGenJS,
  slide: PptxGenJS.Slide,
  bullets: string[],
  box: PptxRect,
  palette: PptxThemePalette,
  opts: {
    fontFace: string;
    bodyFontSize: number;
    isRtl: boolean;
  }
): void {
  const items = bullets.filter((b) => Boolean(b && b.trim())).slice(0, 4);
  if (items.length === 0) return;

  const count = items.length;
  const gap = 0.24;
  const cardW = (box.w - gap * (count - 1)) / count;
  const cardColors = [palette.primary, palette.accent, palette.emerald, '2563EB'];
  const adaptedFont = computeAdaptiveArabicFontSize(items, opts.bodyFontSize - 0.8, 10.5, count >= 4 ? 26 : 34, 9);

  items.forEach((raw, idx) => {
    const visualIdx = opts.isRtl ? count - 1 - idx : idx;
    const x = box.x + visualIdx * (cardW + gap);
    const color = cardColors[idx % cardColors.length];
    const parsed = splitColumnCardHeading(raw);

    // Card Container
    slide.addShape(pptx.ShapeType.roundRect, {
      x,
      y: box.y,
      w: cardW,
      h: box.h,
      rectRadius: 0.12,
      fill: { color: palette.contentCardSurface },
      line: { color: palette.contentCardBorder, width: 1.2 },
    });

    // Top Spotlight Accent Header
    slide.addShape(pptx.ShapeType.rect, {
      x: x + 0.14,
      y: box.y + 0.1,
      w: cardW - 0.28,
      h: 0.1,
      fill: { color },
      line: { color },
    });

    // Oversized KPI Numeral / Keyword Crest
    slide.addText(`0${idx + 1}`, {
      x: x + 0.16,
      y: box.y + 0.32,
      w: cardW - 0.32,
      h: 0.72,
      fontFace: 'Calibri',
      fontSize: 36,
      bold: true,
      color,
      align: 'center',
      valign: 'middle',
    });

    // Optional Concept Heading
    const headingText = parsed.heading || (opts.isRtl ? `محور رئيس ${idx + 1}` : `Key Pillar ${idx + 1}`);
    slide.addText(headingText, {
      x: x + 0.14,
      y: box.y + 1.08,
      w: cardW - 0.28,
      h: 0.54,
      fontFace: opts.fontFace,
      fontSize: 13.5,
      bold: true,
      color: palette.darkContent ? 'FFFFFF' : palette.primary,
      align: 'center',
      valign: 'middle',
      rtlMode: opts.isRtl,
    });

    // Subtle divider
    slide.addShape(pptx.ShapeType.line, {
      x: x + 0.4,
      y: box.y + 1.7,
      w: cardW - 0.8,
      h: 0,
      line: { color: palette.accent, width: 1.2 },
    });

    // Explanation body
    slide.addText(parsed.body, {
      x: x + 0.16,
      y: box.y + 1.84,
      w: cardW - 0.32,
      h: Math.max(0.9, box.h - 2.0),
      fontFace: opts.fontFace,
      fontSize: adaptedFont,
      color: palette.contentTextCol,
      align: 'center',
      valign: 'top',
      rtlMode: opts.isRtl,
    });
  });
}

/**
 * 5. Native Bloom's Taxonomy / Progressive Mastery Ladder (`bloom_ladder`) — 100% Editable Shapes.
 */
export function renderNativeBloomLadderSlide(
  pptx: PptxGenJS,
  slide: PptxGenJS.Slide,
  bullets: string[],
  box: PptxRect,
  palette: PptxThemePalette,
  opts: {
    fontFace: string;
    bodyFontSize: number;
    isRtl: boolean;
  }
): void {
  const items = bullets.filter((b) => Boolean(b && b.trim())).slice(0, 6);
  if (items.length === 0) return;

  const count = items.length;
  const gapY = 0.1;
  const rowH = Math.min(0.84, (box.h - gapY * (count - 1)) / count);
  const bloomColors = ['64748B', '0284C7', '0D9488', 'D97706', '7C3AED', palette.primary];
  const bloomNamesAr = ['التذكر', 'الفهم', 'التطبيق', 'التحليل', 'التقويم', 'الابتكار'];
  const bloomNamesEn = ['Remember', 'Understand', 'Apply', 'Analyze', 'Evaluate', 'Create'];
  const adaptedFont = computeAdaptiveArabicFontSize(items, opts.bodyFontSize - 1, 10, 56, 10);

  items.forEach((raw, idx) => {
    const parsed = splitColumnCardHeading(raw);
    // Progressive step width indentation creating a clean visual staircase
    const indentRatio = ((count - 1 - idx) / Math.max(1, count)) * 0.24;
    const indentPx = box.w * indentRatio;
    const barW = box.w - indentPx;
    const barX = opts.isRtl ? box.x + indentPx : box.x;
    const y = box.y + idx * (rowH + gapY);
    const stepColor = bloomColors[idx % bloomColors.length];

    // Stepped bar card
    slide.addShape(pptx.ShapeType.roundRect, {
      x: barX,
      y,
      w: barW,
      h: rowH,
      rectRadius: 0.08,
      fill: { color: palette.contentCardSurface },
      line: { color: stepColor, width: 1.2 },
    });

    // Level badge capsule on start edge
    const badgeW = 1.55;
    const badgeX = opts.isRtl ? barX + barW - badgeW - 0.08 : barX + 0.08;
    slide.addShape(pptx.ShapeType.roundRect, {
      x: badgeX,
      y: y + 0.08,
      w: badgeW,
      h: rowH - 0.16,
      rectRadius: 0.06,
      fill: { color: stepColor },
      line: { color: stepColor },
    });

    const levelLabel =
      parsed.heading ||
      `${idx + 1}. ${(opts.isRtl ? bloomNamesAr : bloomNamesEn)[idx % 6]}`;
    slide.addText(levelLabel.slice(0, 18), {
      x: badgeX + 0.04,
      y: y + 0.08,
      w: badgeW - 0.08,
      h: rowH - 0.16,
      fontFace: opts.fontFace,
      fontSize: 10.5,
      bold: true,
      color: 'FFFFFF',
      align: 'center',
      valign: 'middle',
      rtlMode: opts.isRtl,
    });

    // Step description
    const descX = opts.isRtl ? barX + 0.16 : barX + badgeW + 0.22;
    const descW = Math.max(1.5, barW - badgeW - 0.38);
    slide.addText(parsed.body, {
      x: descX,
      y: y + 0.05,
      w: descW,
      h: rowH - 0.1,
      fontFace: opts.fontFace,
      fontSize: adaptedFont,
      color: palette.contentTextCol,
      align: opts.isRtl ? 'right' : 'left',
      valign: 'middle',
      rtlMode: opts.isRtl,
    });
  });
}

/**
 * 6. Native Pedagogical Sequence Arc (`pedagogical_arc`) — 100% Editable Stepped Lesson Progression Infographic.
 * Connects 3–5 sequential teaching stages (التهيئة ← الاستكشاف ← البناء ← التطبيق ← التقويم)
 * along a golden progression rail with circular stage medallions, elevation stagger, and structured cards.
 */
export function renderNativePedagogicalArcSlide(
  pptx: PptxGenJS,
  slide: PptxGenJS.Slide,
  bullets: string[],
  box: PptxRect,
  palette: PptxThemePalette,
  opts: {
    fontFace: string;
    bodyFontSize: number;
    isRtl: boolean;
  }
): void {
  const items = bullets.filter((b) => Boolean(b && b.trim())).slice(0, 5);
  if (items.length === 0) return;

  const count = items.length;
  const gap = 0.22;
  const cardW = (box.w - gap * (count - 1)) / count;
  const defaultStagesAr = ['التهيئة', 'الاستكشاف', 'البناء', 'التطبيق', 'التقويم'];
  const defaultStagesEn = ['Hook', 'Explore', 'Build', 'Apply', 'Assess'];
  const stageColors = [palette.primary, palette.emerald, palette.accent, '0284C7', '7C3AED'];
  const adaptedFont = computeAdaptiveArabicFontSize(items, opts.bodyFontSize - 1, 10, count >= 4 ? 24 : 34, 9);

  // Horizontal golden progression rail behind stage medallions
  const railY = box.y + 0.36;
  slide.addShape(pptx.ShapeType.rect, {
    x: box.x + cardW * 0.45,
    y: railY,
    w: Math.max(0.5, box.w - cardW * 0.9),
    h: 0.07,
    fill: { color: palette.accent },
    line: { color: palette.accent },
  });

  items.forEach((raw, idx) => {
    const visualIdx = opts.isRtl ? count - 1 - idx : idx;
    const x = box.x + visualIdx * (cardW + gap);
    const color = stageColors[idx % stageColors.length];
    const parsed = splitColumnCardHeading(raw);

    // Subtle rising/arcing vertical elevation per stage
    const arcLift = count >= 3 ? Math.round(Math.sin((idx / Math.max(1, count - 1)) * Math.PI) * 14) / 100 : 0;

    // Circular stage medallion on the progression rail
    const medalSize = 0.62;
    const medalX = x + (cardW - medalSize) / 2;
    const medalY = railY - medalSize / 2 + 0.035;
    slide.addShape(pptx.ShapeType.ellipse, {
      x: medalX,
      y: medalY,
      w: medalSize,
      h: medalSize,
      fill: { color },
      line: { color: 'FFFFFF', width: 2 },
    });
    slide.addText(`0${idx + 1}`, {
      x: medalX,
      y: medalY,
      w: medalSize,
      h: medalSize,
      fontFace: 'Calibri',
      fontSize: 14,
      bold: true,
      color: 'FFFFFF',
      align: 'center',
      valign: 'middle',
    });

    // Connector chevron between stages
    if (idx < count - 1) {
      const arrowX = opts.isRtl ? x - gap : x + cardW;
      slide.addText(opts.isRtl ? '◀' : '▶', {
        x: arrowX,
        y: medalY + 0.12,
        w: gap,
        h: 0.36,
        fontFace: 'Calibri',
        fontSize: 11,
        bold: true,
        color: palette.accent,
        align: 'center',
        valign: 'middle',
      });
    }

    // Vertical connector tick from rail down to card
    const cardTop = box.y + 0.92 - arcLift;
    const cardH = Math.max(1.85, box.y + box.h - cardTop);
    slide.addShape(pptx.ShapeType.rect, {
      x: x + cardW / 2 - 0.02,
      y: medalY + medalSize,
      w: 0.04,
      h: Math.max(0.08, cardTop - (medalY + medalSize)),
      fill: { color },
      line: { color },
    });

    // Stage Card Container
    slide.addShape(pptx.ShapeType.roundRect, {
      x,
      y: cardTop,
      w: cardW,
      h: cardH,
      rectRadius: 0.11,
      fill: { color: palette.contentCardSurface },
      line: { color, width: 1.3 },
    });

    // Top Colored Stage Pill Banner
    const hdrH = 0.46;
    slide.addShape(pptx.ShapeType.roundRect, {
      x: x + 0.08,
      y: cardTop + 0.08,
      w: cardW - 0.16,
      h: hdrH,
      rectRadius: 0.07,
      fill: { color },
      line: { color },
    });

    const stageLabel =
      parsed.heading || (opts.isRtl ? defaultStagesAr[idx % 5] : defaultStagesEn[idx % 5]);
    slide.addText(stageLabel.slice(0, 22), {
      x: x + 0.12,
      y: cardTop + 0.1,
      w: cardW - 0.24,
      h: hdrH - 0.04,
      fontFace: opts.fontFace,
      fontSize: count >= 5 ? 10.5 : 12,
      bold: true,
      color: 'FFFFFF',
      align: 'center',
      valign: 'middle',
      rtlMode: opts.isRtl,
    });

    // Stage Body
    slide.addText(parsed.body, {
      x: x + 0.14,
      y: cardTop + hdrH + 0.18,
      w: cardW - 0.28,
      h: Math.max(1.0, cardH - hdrH - 0.3),
      fontFace: opts.fontFace,
      fontSize: adaptedFont,
      color: palette.contentTextCol,
      align: opts.isRtl ? 'right' : 'left',
      valign: 'top',
      rtlMode: opts.isRtl,
    });
  });
}

/**
 * 7. Native Architectural Evidence & Pillars Infographic (`evidence_pillars`) — 100% Editable Shapes.
 * Ideal for Islamic principles (أصول الدين / أركان / دعائم / شواهد وأدلة): renders a unifying crown pediment,
 * 3–4 vertical structured pillars with golden capitals, and a solid foundation plinth at the base.
 */
export function renderNativeEvidencePillarsSlide(
  pptx: PptxGenJS,
  slide: PptxGenJS.Slide,
  bullets: string[],
  box: PptxRect,
  palette: PptxThemePalette,
  opts: {
    fontFace: string;
    bodyFontSize: number;
    isRtl: boolean;
    pedimentLabel?: string;
  }
): void {
  const items = bullets.filter((b) => Boolean(b && b.trim())).slice(0, 4);
  if (items.length === 0) return;

  const count = items.length;
  const pedimentH = 0.56;
  const plinthH = 0.34;
  const pillarTop = box.y + pedimentH + 0.14;
  const pillarH = Math.max(1.75, box.h - pedimentH - plinthH - 0.26);
  const gap = 0.24;
  const colW = (box.w - gap * (count - 1)) / count;
  const pillarAccents = [palette.primary, palette.emerald, palette.accent, '0F4C5C'];
  const adaptedFont = computeAdaptiveArabicFontSize(items, opts.bodyFontSize - 1, 10, count >= 4 ? 25 : 34, 8);

  // Top Unifying Crown Beam / Pediment
  slide.addShape(pptx.ShapeType.roundRect, {
    x: box.x,
    y: box.y,
    w: box.w,
    h: pedimentH,
    rectRadius: 0.08,
    fill: { color: palette.primary },
    line: { color: palette.accent, width: 1.5 },
  });
  slide.addText(
    (opts.pedimentLabel || (opts.isRtl ? 'الأركان والشواهد الأساسية للدرس' : 'Core Pillars & Verified Evidence')).slice(0, 68),
    {
      x: box.x + 0.2,
      y: box.y + 0.04,
      w: box.w - 0.4,
      h: pedimentH - 0.08,
      fontFace: opts.fontFace,
      fontSize: 13.5,
      bold: true,
      color: 'FFFFFF',
      align: 'center',
      valign: 'middle',
      rtlMode: opts.isRtl,
    }
  );

  // Individual Architectural Columns
  items.forEach((raw, idx) => {
    const visualIdx = opts.isRtl ? count - 1 - idx : idx;
    const x = box.x + visualIdx * (colW + gap);
    const colColor = pillarAccents[idx % pillarAccents.length];
    const parsed = splitColumnCardHeading(raw);

    // Golden Capital Bar at Top of Pillar
    slide.addShape(pptx.ShapeType.roundRect, {
      x: x + 0.04,
      y: pillarTop,
      w: colW - 0.08,
      h: 0.16,
      rectRadius: 0.04,
      fill: { color: palette.accent },
      line: { color: palette.accent },
    });

    // Main Pillar Shaft Card
    slide.addShape(pptx.ShapeType.roundRect, {
      x,
      y: pillarTop + 0.14,
      w: colW,
      h: pillarH - 0.14,
      rectRadius: 0.09,
      fill: { color: palette.contentCardSurface },
      line: { color: colColor, width: 1.3 },
    });

    // Pillar Number Medallion + Title
    const badgeW = 0.44;
    const badgeX = opts.isRtl ? x + colW - badgeW - 0.14 : x + 0.14;
    slide.addShape(pptx.ShapeType.ellipse, {
      x: badgeX,
      y: pillarTop + 0.28,
      w: badgeW,
      h: badgeW,
      fill: { color: colColor },
      line: { color: colColor },
    });
    slide.addText(`${idx + 1}`, {
      x: badgeX,
      y: pillarTop + 0.28,
      w: badgeW,
      h: badgeW,
      fontFace: 'Calibri',
      fontSize: 12,
      bold: true,
      color: 'FFFFFF',
      align: 'center',
      valign: 'middle',
    });

    const headingX = opts.isRtl ? x + 0.12 : x + badgeW + 0.24;
    const headingW = Math.max(0.8, colW - badgeW - 0.38);
    slide.addText(
      (parsed.heading || (opts.isRtl ? `الركن ${idx + 1}` : `Pillar ${idx + 1}`)).slice(0, 28),
      {
        x: headingX,
        y: pillarTop + 0.26,
        w: headingW,
        h: 0.48,
        fontFace: opts.fontFace,
        fontSize: 12.5,
        bold: true,
        color: palette.darkContent ? 'FFFFFF' : colColor,
        align: opts.isRtl ? 'right' : 'left',
        valign: 'middle',
        rtlMode: opts.isRtl,
      }
    );

    // Subtle divider line inside pillar
    slide.addShape(pptx.ShapeType.line, {
      x: x + 0.18,
      y: pillarTop + 0.82,
      w: colW - 0.36,
      h: 0,
      line: { color: palette.contentCardBorder, width: 1 },
    });

    // Pillar Body Text
    slide.addText(parsed.body, {
      x: x + 0.14,
      y: pillarTop + 0.92,
      w: colW - 0.28,
      h: Math.max(0.9, pillarH - 1.04),
      fontFace: opts.fontFace,
      fontSize: adaptedFont,
      color: palette.contentTextCol,
      align: opts.isRtl ? 'right' : 'left',
      valign: 'top',
      rtlMode: opts.isRtl,
    });
  });

  // Solid Foundation Plinth Bar
  const plinthY = box.y + box.h - plinthH;
  slide.addShape(pptx.ShapeType.roundRect, {
    x: box.x,
    y: plinthY,
    w: box.w,
    h: plinthH,
    rectRadius: 0.05,
    fill: { color: palette.accent },
    line: { color: palette.accent },
  });
  slide.addText(
    opts.isRtl ? 'القاعدة التربوية والمنهجية الجامعة' : 'Unifying Pedagogical Foundation',
    {
      x: box.x + 0.2,
      y: plinthY + 0.02,
      w: box.w - 0.4,
      h: plinthH - 0.04,
      fontFace: opts.fontFace,
      fontSize: 10.5,
      bold: true,
      color: '0B1F3A',
      align: 'center',
      valign: 'middle',
      rtlMode: opts.isRtl,
    }
  );
}

/**
 * 8. Native Cause → Value Bridge → Impact Flow (`cause_effect`) — 100% Editable Shapes.
 * Clearly maps causes/principles on the start side through a golden analytical connector to real-life results/fruits.
 */
export function renderNativeCauseEffectSlide(
  pptx: PptxGenJS,
  slide: PptxGenJS.Slide,
  bullets: string[],
  box: PptxRect,
  palette: PptxThemePalette,
  opts: {
    fontFace: string;
    bodyFontSize: number;
    isRtl: boolean;
  }
): void {
  const items = bullets.filter((b) => Boolean(b && b.trim())).slice(0, 4);
  if (items.length === 0) return;

  // Parse each bullet into { cause, effect } using ← / → / : / - separators, or split cleanly
  const pairs = items.map((raw, idx) => {
    const arrowSplit = raw.split(/\s*(?:←|→|=>|->|؛)\s*/).filter(Boolean);
    if (arrowSplit.length >= 2) {
      return {
        cause: arrowSplit[0].trim(),
        effect: arrowSplit.slice(1).join(' — ').trim(),
      };
    }
    const colon = splitColumnCardHeading(raw);
    if (colon.heading) {
      return { cause: colon.heading, effect: colon.body };
    }
    return {
      cause: opts.isRtl ? `المقدّمة / السبب ${idx + 1}` : `Cause ${idx + 1}`,
      effect: raw.trim(),
    };
  });

  const hdrH = 0.48;
  const centerGap = 0.86;
  const sideW = (box.w - centerGap) / 2;
  const causeX = opts.isRtl ? box.x + sideW + centerGap : box.x;
  const effectX = opts.isRtl ? box.x : box.x + sideW + centerGap;

  // Column Headers
  slide.addShape(pptx.ShapeType.roundRect, {
    x: causeX,
    y: box.y,
    w: sideW,
    h: hdrH,
    rectRadius: 0.08,
    fill: { color: palette.primary },
    line: { color: palette.primary },
  });
  slide.addText(opts.isRtl ? 'السبب / المنطلق التربوي' : 'Cause / Root Principle', {
    x: causeX + 0.12,
    y: box.y + 0.04,
    w: sideW - 0.24,
    h: hdrH - 0.08,
    fontFace: opts.fontFace,
    fontSize: 13,
    bold: true,
    color: 'FFFFFF',
    align: 'center',
    valign: 'middle',
    rtlMode: opts.isRtl,
  });

  slide.addShape(pptx.ShapeType.roundRect, {
    x: effectX,
    y: box.y,
    w: sideW,
    h: hdrH,
    rectRadius: 0.08,
    fill: { color: palette.emerald },
    line: { color: palette.emerald },
  });
  slide.addText(opts.isRtl ? 'الأثر والنتيجة في السلوك والحياة' : 'Impact & Real-Life Outcome', {
    x: effectX + 0.12,
    y: box.y + 0.04,
    w: sideW - 0.24,
    h: hdrH - 0.08,
    fontFace: opts.fontFace,
    fontSize: 13,
    bold: true,
    color: 'FFFFFF',
    align: 'center',
    valign: 'middle',
    rtlMode: opts.isRtl,
  });

  const rowsTop = box.y + hdrH + 0.18;
  const rowsAreaH = Math.max(1.8, box.h - hdrH - 0.18);
  const rowGap = 0.14;
  const rowH = Math.min(1.02, (rowsAreaH - rowGap * Math.max(0, pairs.length - 1)) / pairs.length);
  const adaptedFont = computeAdaptiveArabicFontSize(items, opts.bodyFontSize - 0.8, 10, 38, 10);

  pairs.forEach((pair, idx) => {
    const ry = rowsTop + idx * (rowH + rowGap);

    // Cause card
    slide.addShape(pptx.ShapeType.roundRect, {
      x: causeX,
      y: ry,
      w: sideW,
      h: rowH,
      rectRadius: 0.09,
      fill: { color: palette.contentCardSurface },
      line: { color: palette.primary, width: 1.2 },
    });
    slide.addText(pair.cause, {
      x: causeX + 0.18,
      y: ry + 0.05,
      w: sideW - 0.36,
      h: rowH - 0.1,
      fontFace: opts.fontFace,
      fontSize: adaptedFont,
      bold: true,
      color: palette.darkContent ? 'FFFFFF' : palette.primary,
      align: opts.isRtl ? 'right' : 'left',
      valign: 'middle',
      rtlMode: opts.isRtl,
    });

    // Golden Directional Connector Arrow Badge in Center
    const arrowBoxX = box.x + sideW + 0.1;
    const arrowBoxW = centerGap - 0.2;
    const badgeH = Math.min(0.44, rowH - 0.12);
    const badgeY = ry + (rowH - badgeH) / 2;
    slide.addShape(pptx.ShapeType.roundRect, {
      x: arrowBoxX,
      y: badgeY,
      w: arrowBoxW,
      h: badgeH,
      rectRadius: 0.18,
      fill: { color: palette.accent },
      line: { color: palette.accent },
    });
    slide.addText(opts.isRtl ? '◀' : '▶', {
      x: arrowBoxX,
      y: badgeY,
      w: arrowBoxW,
      h: badgeH,
      fontFace: 'Calibri',
      fontSize: 13,
      bold: true,
      color: '0B1F3A',
      align: 'center',
      valign: 'middle',
    });

    // Effect card
    slide.addShape(pptx.ShapeType.roundRect, {
      x: effectX,
      y: ry,
      w: sideW,
      h: rowH,
      rectRadius: 0.09,
      fill: { color: palette.darkContent ? '0F2D27' : 'F0FDF4' },
      line: { color: palette.emerald, width: 1.2 },
    });
    slide.addText(pair.effect, {
      x: effectX + 0.18,
      y: ry + 0.05,
      w: sideW - 0.36,
      h: rowH - 0.1,
      fontFace: opts.fontFace,
      fontSize: adaptedFont,
      color: palette.darkContent ? 'DCFCE7' : '064E3B',
      align: opts.isRtl ? 'right' : 'left',
      valign: 'middle',
      rtlMode: opts.isRtl,
    });
  });
}


