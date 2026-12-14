/**
 * 1:1 Presentation PDF Exporter (Fixed Fonts & Locked 16:9 Layout)
 *
 * Exports the entire slide deck as a print-ready 16:9 landscape PDF document
 * using sandbox-safe hidden iframe printing. Guarantees:
 * - Zero font-shift on school computers/projectors (Cairo / Tajawal / Amiri locked)
 * - Exact preservation of user-uploaded logos and slide images (object-fit: contain)
 * - Full visual parity for Cover, Section Dividers, Comparison VS, KPI Spotlight,
 *   Bloom Ladder, Process Flow, Quote Spotlight, Timeline Infographic, Multi-Column,
 *   Tables, and Standard Split Slides.
 */

import type { LessonProject, PresentationSlide } from '../types/lesson';
import {
  escapePrintHtml,
  isSafePrintImageUrl,
  printHtmlViaHiddenIframe,
} from './pdfPrintCore';

export interface PresentationPdfExportOptions {
  schoolName?: string;
  schoolLogoUrl?: string;
  teacherName?: string;
}

const DEFAULT_ORG_1 = 'جمعية التعليم الديني الإسلامي';
const DEFAULT_ORG_2 = 'دائرة التربية الدينية في بيروت';
const DEFAULT_LOGO_URL =
  '/assets/aistudio/56936286_2652204891518005_9007905922890072064_n_38ee3e9e.png';

function safeHex(color: string | undefined, fallback: string): string {
  const c = (color || '').trim();
  return /^#[0-9a-fA-F]{6}$/.test(c) ? c : fallback;
}

function isDarkHex(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum < 0.45;
}

function resolveSlideImageSrc(slide: PresentationSlide): string | null {
  const candidates = [slide.imageDataUrl, slide.imageUrl];
  for (const src of candidates) {
    if (isSafePrintImageUrl(src)) {
      return src!.trim();
    }
  }
  return null;
}

function buildCoverSlideHtml(
  project: LessonProject,
  slide: PresentationSlide,
  opts: {
    isRtl: boolean;
    primary: string;
    accent: string;
    schoolName: string;
    teacherName: string;
    logoSrc: string;
  }
): string {
  const { isRtl, primary, accent, schoolName, teacherName, logoSrc } = opts;
  const title = slide.title || project.title || (isRtl ? 'درس تعليمي' : 'Educational Lesson');
  const subtitle =
    slide.subtitle ||
    [project.subject, project.grade, project.stage].filter(Boolean).join(' • ');
  const imgSrc = resolveSlideImageSrc(slide);

  const metaPills = [
    project.subject,
    project.grade,
    project.stage,
    project.durationMinutes ? `${project.durationMinutes} ${isRtl ? 'دقيقة' : 'min'}` : '',
  ]
    .filter(Boolean)
    .map((pill) => `<span class="cover-pill">${escapePrintHtml(pill)}</span>`)
    .join('');

  return `
    <section class="slide-page slide-cover" style="background: linear-gradient(135deg, ${primary} 0%, #071426 100%);">
      <div class="cover-accent-strip" style="background:${accent};"></div>
      <div class="cover-inner">
        <div class="cover-top">
          <div class="cover-org-block">
            ${
              logoSrc
                ? `<div class="cover-logo-box"><img src="${escapePrintHtml(logoSrc)}" alt="School Logo" class="verbatim-img" /></div>`
                : ''
            }
            <div>
              <div class="cover-org-name">${escapePrintHtml(schoolName)}</div>
              ${
                teacherName
                  ? `<div class="cover-teacher-name">${isRtl ? 'إعداد المعلم/ة:' : 'Prepared by:'} ${escapePrintHtml(teacherName)}</div>`
                  : ''
              }
            </div>
          </div>
          <div class="cover-badge" style="border-color:${accent}; color:${accent};">
            ${isRtl ? 'عرض تعليمي تفاعلي 16:9' : 'Interactive 16:9 Lesson Deck'}
          </div>
        </div>

        <div class="cover-main ${imgSrc ? 'cover-main-split' : ''}">
          <div class="cover-text">
            <div class="cover-kicker" style="color:${accent};">
              ${escapePrintHtml(project.subject || (isRtl ? 'الدرس التعليمي' : 'Lesson Presentation'))}
            </div>
            <h1 class="cover-title">${escapePrintHtml(title)}</h1>
            ${subtitle ? `<p class="cover-subtitle">${escapePrintHtml(subtitle)}</p>` : ''}
            ${metaPills ? `<div class="cover-pills">${metaPills}</div>` : ''}
          </div>
          ${
            imgSrc
              ? `<div class="cover-visual-frame"><img src="${escapePrintHtml(imgSrc)}" alt="" class="verbatim-img" /></div>`
              : ''
          }
        </div>

        <div class="cover-footer">
          <span>${escapePrintHtml(schoolName)}</span>
          <span>1 / ${project.presentation?.slides?.length || 1}</span>
        </div>
      </div>
    </section>
  `;
}

function buildSectionDividerHtml(
  slide: PresentationSlide,
  slideIdx: number,
  totalSlides: number,
  opts: { isRtl: boolean; primary: string; accent: string; schoolName: string }
): string {
  const { isRtl, primary, accent, schoolName } = opts;
  return `
    <section class="slide-page slide-divider" style="background: linear-gradient(125deg, ${primary} 0%, #09182D 100%);">
      <div class="divider-band" style="background:${accent};"></div>
      <div class="divider-content">
        <div class="divider-kicker" style="color:${accent};">
          ${isRtl ? 'محور تعليمي جديد' : 'Lesson Section'}
        </div>
        <h2 class="divider-title">${escapePrintHtml(slide.title)}</h2>
        ${
          slide.subtitle
            ? `<p class="divider-subtitle">${escapePrintHtml(slide.subtitle)}</p>`
            : ''
        }
        ${
          slide.bullets && slide.bullets.length > 0
            ? `<div class="divider-points">${slide.bullets
                .slice(0, 3)
                .map((b) => `<span class="divider-point">${escapePrintHtml(b)}</span>`)
                .join('')}</div>`
            : ''
        }
      </div>
      <div class="slide-footer slide-footer-dark">
        <span>${escapePrintHtml(schoolName)}</span>
        <span>${slideIdx + 1} / ${totalSlides}</span>
      </div>
    </section>
  `;
}

function buildSlideBodyHtml(
  slide: PresentationSlide,
  project: LessonProject,
  opts: { isRtl: boolean; primary: string; accent: string; darkSurface: boolean }
): string {
  const { isRtl, primary, accent, darkSurface } = opts;
  const bullets = (slide.bullets || []).filter((b) => b && b.trim().length > 0);
  const imgSrc = resolveSlideImageSrc(slide);
  const cardBg = darkSurface ? 'rgba(255,255,255,0.07)' : '#FFFFFF';
  const cardBorder = darkSurface ? 'rgba(255,255,255,0.16)' : '#E2E8F0';
  const mutedColor = darkSurface ? '#CBD5E1' : '#475569';

  // 1. Comparison VS layout
  if (slide.layout === 'comparison_vs') {
    const mid = Math.max(1, Math.ceil(bullets.length / 2));
    const rightItems = bullets.slice(0, mid);
    const leftItems = bullets.slice(mid);
    return `
      <div class="vs-grid">
        <div class="vs-card" style="background:${cardBg}; border-color:${primary};">
          <div class="vs-card-head" style="background:${primary}; color:#FFFFFF;">
            ${isRtl ? 'الجانب الأول' : 'Side A'}
          </div>
          <ul class="clean-list">
            ${rightItems.map((b) => `<li>${escapePrintHtml(b)}</li>`).join('')}
          </ul>
        </div>
        <div class="vs-badge" style="background:${accent}; color:#0B1F3A;">VS</div>
        <div class="vs-card" style="background:${cardBg}; border-color:${accent};">
          <div class="vs-card-head" style="background:${accent}; color:#0B1F3A;">
            ${isRtl ? 'الجانب الثاني' : 'Side B'}
          </div>
          <ul class="clean-list">
            ${(leftItems.length > 0 ? leftItems : [isRtl ? 'نقاط المقارنة التكميلية' : 'Comparison points'])
              .map((b) => `<li>${escapePrintHtml(b)}</li>`)
              .join('')}
          </ul>
        </div>
      </div>
    `;
  }

  // 2. KPI Spotlight cards
  if (slide.layout === 'kpi_spotlight') {
    const items = bullets.slice(0, 4);
    return `
      <div class="kpi-grid" style="grid-template-columns: repeat(${Math.max(2, Math.min(4, items.length))}, 1fr);">
        ${items
          .map((item, idx) => {
            const parts = item.split(/[:–-]/);
            const metric =
              parts.length > 1 && parts[0].trim().length <= 16
                ? parts[0].trim()
                : `0${idx + 1}`;
            const label = parts.length > 1 && parts[0].trim().length <= 16
              ? parts.slice(1).join(' ').trim()
              : item;
            return `
              <div class="kpi-card" style="background:${cardBg}; border-color:${cardBorder}; border-top: 5px solid ${idx % 2 === 0 ? primary : accent};">
                <div class="kpi-number" style="color:${idx % 2 === 0 ? accent : primary};">${escapePrintHtml(metric)}</div>
                <div class="kpi-label">${escapePrintHtml(label)}</div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  }

  // 3. Bloom Ladder staircase
  if (slide.layout === 'bloom_ladder') {
    const steps = bullets.slice(0, 6);
    const tones = ['#0F766E', '#0284C7', '#1D4ED8', '#7C3AED', '#B45309', '#991B1B'];
    return `
      <div class="bloom-stack">
        ${steps
          .map((step, idx) => {
            const indentPct = idx * 4;
            const tone = tones[idx % tones.length];
            return `
              <div class="bloom-rung" style="margin-inline-start:${indentPct}%; background:${cardBg}; border-color:${tone};">
                <span class="bloom-num" style="background:${tone};">${idx + 1}</span>
                <span class="bloom-text">${escapePrintHtml(step)}</span>
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  }

  // 3B. Pedagogical Sequence Arc
  if (slide.layout === 'pedagogical_arc') {
    const items = bullets.slice(0, 5);
    const stageColors = [primary, '#0F766E', accent, '#0284C7', '#7C3AED'];
    const defaultAr = ['التهيئة', 'الاستكشاف', 'البناء', 'التطبيق', 'التقويم'];
    const defaultEn = ['Hook', 'Explore', 'Build', 'Apply', 'Assess'];
    return `
      <div class="arc-wrap">
        <div class="arc-rail" style="background:${accent};"></div>
        <div class="arc-grid" style="grid-template-columns: repeat(${Math.max(2, items.length)}, 1fr);">
          ${items
            .map((item, idx) => {
              const col = stageColors[idx % stageColors.length];
              const parts = item.split(/[:–—]/);
              const head =
                parts.length > 1 && parts[0].trim().length <= 24
                  ? parts[0].trim()
                  : (isRtl ? defaultAr : defaultEn)[idx % 5];
              const body =
                parts.length > 1 && parts[0].trim().length <= 24
                  ? parts.slice(1).join(' ').trim()
                  : item;
              return `
                <div class="arc-col">
                  <div class="arc-medal" style="background:${col};">0${idx + 1}</div>
                  <div class="arc-card" style="background:${cardBg}; border-color:${col};">
                    <div class="arc-card-head" style="background:${col};">${escapePrintHtml(head)}</div>
                    <div class="arc-card-body">${escapePrintHtml(body)}</div>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      </div>
    `;
  }

  // 3C. Architectural Evidence & Pillars
  if (slide.layout === 'evidence_pillars') {
    const items = bullets.slice(0, 4);
    const pillarTones = [primary, '#14532D', accent, '#0F4C5C'];
    const crownText =
      slide.keyIdea ||
      slide.subtitle ||
      (isRtl ? 'الأركان والشواهد الأساسية للدرس' : 'Core Pillars & Verified Evidence');
    return `
      <div class="pillars-wrap">
        <div class="pillars-crown" style="background:${primary}; border-color:${accent};">
          ${escapePrintHtml(crownText)}
        </div>
        <div class="pillars-grid" style="grid-template-columns: repeat(${Math.max(2, items.length)}, 1fr);">
          ${items
            .map((item, idx) => {
              const tone = pillarTones[idx % pillarTones.length];
              const parts = item.split(/[:–—]/);
              const head =
                parts.length > 1 && parts[0].trim().length <= 26
                  ? parts[0].trim()
                  : isRtl
                  ? `الركن ${idx + 1}`
                  : `Pillar ${idx + 1}`;
              const body =
                parts.length > 1 && parts[0].trim().length <= 26
                  ? parts.slice(1).join(' ').trim()
                  : item;
              return `
                <div class="pillar-card" style="background:${cardBg}; border-color:${tone};">
                  <div class="pillar-cap" style="background:${accent};"></div>
                  <div class="pillar-head">
                    <span class="pillar-num" style="background:${tone};">${idx + 1}</span>
                    <span class="pillar-title" style="color:${darkSurface ? '#FFFFFF' : tone};">${escapePrintHtml(head)}</span>
                  </div>
                  <div class="pillar-body">${escapePrintHtml(body)}</div>
                </div>
              `;
            })
            .join('')}
        </div>
        <div class="pillars-plinth" style="background:${accent};">
          ${isRtl ? 'القاعدة التربوية والمنهجية الجامعة' : 'Unifying Pedagogical Foundation'}
        </div>
      </div>
    `;
  }

  // 3D. Cause & Effect Pedagogical Flow
  if (slide.layout === 'cause_effect') {
    const items = bullets.slice(0, 4);
    return `
      <div class="ce-wrap">
        <div class="ce-head-row">
          <div class="ce-head" style="background:${primary};">
            ${isRtl ? 'السبب / المنطلق التربوي' : 'Cause / Root Principle'}
          </div>
          <div></div>
          <div class="ce-head" style="background:#0F766E;">
            ${isRtl ? 'الأثر والنتيجة في السلوك والحياة' : 'Impact & Real-Life Outcome'}
          </div>
        </div>
        <div class="ce-rows">
          ${items
            .map((raw, idx) => {
              const arrowParts = raw.split(/\s*(?:←|→|=>|->|؛)\s*/).filter(Boolean);
              const colonParts = raw.split(/[:–—]/);
              const cause =
                arrowParts.length >= 2
                  ? arrowParts[0].trim()
                  : colonParts.length > 1
                  ? colonParts[0].trim()
                  : isRtl
                  ? `السبب ${idx + 1}`
                  : `Cause ${idx + 1}`;
              const effect =
                arrowParts.length >= 2
                  ? arrowParts.slice(1).join(' — ').trim()
                  : colonParts.length > 1
                  ? colonParts.slice(1).join(' ').trim()
                  : raw;
              return `
                <div class="ce-row">
                  <div class="ce-cause" style="background:${cardBg}; border-color:${primary}; color:${darkSurface ? '#FFFFFF' : primary};">
                    ${escapePrintHtml(cause)}
                  </div>
                  <div class="ce-arrow" style="background:${accent};">${isRtl ? '◀' : '▶'}</div>
                  <div class="ce-effect" style="background:${darkSurface ? 'rgba(15,118,110,0.22)' : '#F0FDF4'}; border-color:#0F766E; color:${darkSurface ? '#DCFCE7' : '#064E3B'};">
                    ${escapePrintHtml(effect)}
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      </div>
    `;
  }

  // 4. Diagram Flow / Sequential Process
  if (slide.layout === 'diagram_flow') {
    const steps = bullets.slice(0, 5);
    return `
      <div class="flow-row">
        ${steps
          .map((step, idx) => {
            const color = idx % 2 === 0 ? primary : accent;
            const arrow =
              idx < steps.length - 1
                ? `<div class="flow-arrow" style="color:${accent};">${isRtl ? '←' : '→'}</div>`
                : '';
            return `
              <div class="flow-card" style="background:${cardBg}; border-color:${color};">
                <div class="flow-circle" style="background:${color}; color:#FFFFFF;">${idx + 1}</div>
                <div class="flow-text">${escapePrintHtml(step)}</div>
              </div>
              ${arrow}
            `;
          })
          .join('')}
      </div>
    `;
  }

  // 5. Quote Spotlight
  if (slide.layout === 'quote_spotlight') {
    const mainQuote =
      slide.quoteCard?.text?.trim() ||
      slide.sacredCitation?.trim() ||
      bullets[0] ||
      slide.subtitle ||
      slide.title;
    const source = slide.quoteCard?.attribution?.trim() || (slide.sacredCitation ? '' : bullets[1] || '');
    const extraBullets =
      slide.quoteCard?.text || slide.sacredCitation ? bullets.slice(0, 3) : bullets.slice(2, 5);
    return `
      <div class="quote-wrap">
        <div class="quote-box" style="background:${cardBg}; border-color:${accent};">
          <div class="quote-mark" style="color:${accent};">“</div>
          <blockquote class="quote-text">${escapePrintHtml(mainQuote)}</blockquote>
          ${
            source
              ? `<div class="quote-source" style="color:${mutedColor};">— ${escapePrintHtml(source)}</div>`
              : ''
          }
        </div>
        ${
          extraBullets.length > 0
            ? `<ul class="clean-list quote-notes">${extraBullets
                .map((b) => `<li>${escapePrintHtml(b)}</li>`)
                .join('')}</ul>`
            : ''
        }
      </div>
    `;
  }

  // 6. Timeline Infographic
  if (slide.layout === 'timeline_infographic') {
    const phases = project.lessonPlan?.timeline || [];
    const items =
      phases.length > 0
        ? phases.slice(0, 5).map((p) => ({
            head: `${p.phase} (${p.minutes}${isRtl ? ' د' : 'm'})`,
            body: [p.teacherRole, p.studentRole].filter(Boolean).join(' · '),
          }))
        : bullets.slice(0, 5).map((b, i) => ({
            head: `${isRtl ? 'المرحلة' : 'Phase'} ${i + 1}`,
            body: b,
          }));
    return `
      <div class="timeline-row">
        ${items
          .map(
            (item, idx) => `
          <div class="timeline-card" style="background:${cardBg}; border-color:${cardBorder}; border-top:4px solid ${idx % 2 === 0 ? primary : accent};">
            <div class="timeline-dot" style="background:${idx % 2 === 0 ? primary : accent};">${idx + 1}</div>
            <div class="timeline-head">${escapePrintHtml(item.head)}</div>
            <div class="timeline-body" style="color:${mutedColor};">${escapePrintHtml(item.body)}</div>
          </div>
        `
          )
          .join('')}
      </div>
    `;
  }

  // 7. Multi-column / Cards Grid
  if (slide.layout === 'multi_column' || slide.layout === 'cards_grid') {
    const cols = slide.columnCount === 3 || bullets.length >= 5 ? 3 : 2;
    return `
      <div class="cards-grid" style="grid-template-columns: repeat(${cols}, 1fr);">
        ${bullets
          .slice(0, 6)
          .map(
            (b, idx) => `
          <div class="grid-card" style="background:${cardBg}; border-color:${cardBorder};">
            <div class="grid-card-num" style="background:${idx % 2 === 0 ? primary : accent}; color:#FFFFFF;">${idx + 1}</div>
            <div class="grid-card-text">${escapePrintHtml(b)}</div>
          </div>
        `
          )
          .join('')}
      </div>
    `;
  }

  // 8. Table + Bullets or Standard Content / Split with Verbatim Image
  const hasTable =
    slide.tableData &&
    Array.isArray(slide.tableData.headers) &&
    slide.tableData.headers.length > 0;

  if (hasTable && slide.tableData) {
    return `
      <div class="table-layout">
        <table class="slide-table">
          <thead>
            <tr>
              ${slide.tableData.headers
                .map(
                  (h) =>
                    `<th style="background:${primary}; color:#FFFFFF;">${escapePrintHtml(h)}</th>`
                )
                .join('')}
            </tr>
          </thead>
          <tbody>
            ${(slide.tableData.rows || [])
              .slice(0, 6)
              .map(
                (row) => `
              <tr>
                ${row.map((cell) => `<td>${escapePrintHtml(cell)}</td>`).join('')}
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
        ${
          bullets.length > 0
            ? `<ul class="clean-list compact-list">${bullets
                .slice(0, 4)
                .map((b) => `<li>${escapePrintHtml(b)}</li>`)
                .join('')}</ul>`
            : ''
        }
      </div>
    `;
  }

  // Adaptive font size for long Arabic content
  const totalChars = bullets.reduce((acc, b) => acc + b.length, 0);
  const bulletFontPx = totalChars > 340 || bullets.length > 5 ? 19 : totalChars > 220 ? 21 : 24;

  const listHtml = `
    <ul class="clean-list" style="font-size:${bulletFontPx}px;">
      ${bullets
        .slice(0, 7)
        .map(
          (b) => `
        <li>
          <span class="bullet-dot" style="background:${accent};"></span>
          <span>${escapePrintHtml(b)}</span>
        </li>
      `
        )
        .join('')}
    </ul>
  `;

  if (imgSrc) {
    return `
      <div class="split-body">
        <div class="split-text">${listHtml}</div>
        <div class="split-media" style="background:${cardBg}; border-color:${cardBorder};">
          <img src="${escapePrintHtml(imgSrc)}" alt="" class="verbatim-img" />
        </div>
      </div>
    `;
  }

  return `<div class="single-body">${listHtml}</div>`;
}

export function buildPresentationPdfHtml(
  project: LessonProject,
  options: PresentationPdfExportOptions = {}
): string {
  const isRtl = project.language !== 'en';
  const dir = isRtl ? 'rtl' : 'ltr';
  const design = project.designConfig;
  const primary = safeHex(design.primaryColor, '#0B1F3A');
  const accent = safeHex(design.accentColor, '#C6A253');
  const bg = safeHex(design.backgroundColor, '#F8FAFC');
  const darkSurface = isDarkHex(bg);
  const textColor = darkSurface ? '#F8FAFC' : '#0F172A';
  const mutedColor = darkSurface ? '#CBD5E1' : '#475569';

  const schoolName =
    options.schoolName?.trim() ||
    design.schoolNameOverride?.trim() ||
    `${DEFAULT_ORG_1} – ${DEFAULT_ORG_2}`;
  const teacherName =
    options.teacherName?.trim() || design.teacherNameOverride?.trim() || '';
  const candidateLogo =
    options.schoolLogoUrl || design.schoolLogoDataUrl || DEFAULT_LOGO_URL;
  const logoSrc = isSafePrintImageUrl(candidateLogo) ? candidateLogo : '';

  const fontStack =
    design.fontFamily === 'Tajawal'
      ? "'Tajawal', 'Cairo', 'Tahoma', sans-serif"
      : design.fontFamily === 'Tahoma'
      ? "'Tahoma', 'Cairo', sans-serif"
      : design.fontFamily === 'Arial'
      ? "'Arial', 'Cairo', sans-serif"
      : "'Cairo', 'Tajawal', 'Tahoma', sans-serif";

  const slides = project.presentation?.slides || [];
  const totalSlides = Math.max(1, slides.length);

  const slidesHtml = slides
    .map((slide, idx) => {
      if (slide.layout === 'cover' || idx === 0) {
        return buildCoverSlideHtml(project, slide, {
          isRtl,
          primary,
          accent,
          schoolName,
          teacherName,
          logoSrc,
        });
      }
      if (slide.layout === 'section_divider') {
        return buildSectionDividerHtml(slide, idx, totalSlides, {
          isRtl,
          primary,
          accent,
          schoolName,
        });
      }

      const bodyHtml = buildSlideBodyHtml(slide, project, {
        isRtl,
        primary,
        accent,
        darkSurface,
      });

      return `
        <section class="slide-page" style="background:${bg}; color:${textColor};">
          <div class="slide-top-bar" style="background:${primary};"></div>
          <div class="slide-header">
            <div class="slide-title-group">
              <div class="slide-kicker" style="color:${accent};">
                ${escapePrintHtml(project.title || project.subject || '')}
                ${slide.pageRef ? ` • ${escapePrintHtml(slide.pageRef)}` : ''}
              </div>
              <h2 class="slide-title" style="color:${darkSurface ? '#FFFFFF' : primary};">
                ${escapePrintHtml(slide.title)}
              </h2>
              ${
                slide.subtitle
                  ? `<div class="slide-subtitle" style="color:${mutedColor};">${escapePrintHtml(slide.subtitle)}</div>`
                  : ''
              }
            </div>
            ${
              logoSrc
                ? `<div class="header-logo-mini"><img src="${escapePrintHtml(logoSrc)}" alt="" class="verbatim-img" /></div>`
                : ''
            }
          </div>

          <div class="slide-body">
            ${bodyHtml}
          </div>

          <div class="slide-footer ${darkSurface ? 'slide-footer-dark' : ''}">
            <span>${escapePrintHtml(schoolName)}${teacherName ? ` · ${escapePrintHtml(teacherName)}` : ''}</span>
            <span class="slide-num" style="color:${accent};">${idx + 1} / ${totalSlides}</span>
          </div>
        </section>
      `;
    })
    .join('\n');

  return `<!DOCTYPE html>
<html lang="${isRtl ? 'ar' : 'en'}" dir="${dir}">
<head>
  <meta charset="UTF-8" />
  <title>${escapePrintHtml(project.title || 'Presentation')} - 16:9 PDF</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Amiri:wght@400;700&family=Cairo:wght@400;600;700;800&family=Tajawal:wght@400;500;700;800&display=swap" rel="stylesheet" />
  <style>
    @page {
      size: 13.333in 7.5in;
      margin: 0;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    html, body {
      margin: 0;
      padding: 0;
      font-family: ${fontStack};
      background: #0F172A;
    }
    .slide-page {
      position: relative;
      width: 13.333in;
      height: 7.5in;
      overflow: hidden;
      page-break-after: always;
      break-after: page;
      display: flex;
      flex-direction: column;
    }
    .slide-page:last-child {
      page-break-after: auto;
      break-after: auto;
    }
    .verbatim-img {
      width: 100%;
      height: 100%;
      object-fit: contain;
      display: block;
    }

    /* Cover */
    .slide-cover { color: #FFFFFF; }
    .cover-accent-strip { position: absolute; top: 0; inset-inline-start: 0; width: 14px; height: 100%; }
    .cover-inner { flex: 1; display: flex; flex-direction: column; justify-content: space-between; padding: 44px 64px 36px 64px; }
    .cover-top { display: flex; align-items: center; justify-content: space-between; gap: 20px; }
    .cover-org-block { display: flex; align-items: center; gap: 16px; }
    .cover-logo-box { width: 76px; height: 76px; background: rgba(255,255,255,0.96); border-radius: 14px; padding: 6px; flex-shrink: 0; }
    .cover-org-name { font-size: 18px; font-weight: 700; color: #FFFFFF; }
    .cover-teacher-name { font-size: 14px; color: #CBD5E1; margin-top: 3px; }
    .cover-badge { border: 1.5px solid; border-radius: 999px; padding: 6px 16px; font-size: 13px; font-weight: 700; }
    .cover-main { flex: 1; display: flex; align-items: center; gap: 40px; padding: 24px 0; }
    .cover-text { flex: 1; }
    .cover-kicker { font-size: 18px; font-weight: 800; margin-bottom: 12px; }
    .cover-title { font-size: 50px; font-weight: 800; line-height: 1.2; margin: 0 0 16px 0; }
    .cover-subtitle { font-size: 22px; color: #E2E8F0; margin: 0 0 24px 0; line-height: 1.45; }
    .cover-pills { display: flex; flex-wrap: wrap; gap: 10px; }
    .cover-pill { background: rgba(255,255,255,0.12); border: 1px solid rgba(255,255,255,0.25); padding: 6px 16px; border-radius: 999px; font-size: 15px; font-weight: 700; }
    .cover-visual-frame { width: 420px; height: 320px; background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.2); border-radius: 18px; padding: 12px; flex-shrink: 0; }
    .cover-footer { display: flex; justify-content: space-between; font-size: 13px; color: #94A3B8; border-top: 1px solid rgba(255,255,255,0.16); padding-top: 14px; }

    /* Section Divider */
    .slide-divider { color: #FFFFFF; justify-content: space-between; }
    .divider-band { position: absolute; top: 0; inset-inline-end: 0; width: 22px; height: 100%; }
    .divider-content { flex: 1; display: flex; flex-direction: column; justify-content: center; padding: 64px 88px; }
    .divider-kicker { font-size: 20px; font-weight: 800; letter-spacing: 0.04em; margin-bottom: 16px; }
    .divider-title { font-size: 54px; font-weight: 800; margin: 0 0 18px 0; line-height: 1.2; }
    .divider-subtitle { font-size: 24px; color: #CBD5E1; margin: 0 0 28px 0; }
    .divider-points { display: flex; flex-wrap: wrap; gap: 12px; }
    .divider-point { background: rgba(255,255,255,0.12); border: 1px solid rgba(255,255,255,0.22); border-radius: 10px; padding: 8px 16px; font-size: 16px; font-weight: 600; }

    /* Standard Slide Chrome */
    .slide-top-bar { height: 10px; width: 100%; flex-shrink: 0; }
    .slide-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 20px; padding: 26px 52px 14px 52px; flex-shrink: 0; }
    .slide-kicker { font-size: 13px; font-weight: 800; margin-bottom: 4px; }
    .slide-title { font-size: 32px; font-weight: 800; margin: 0; line-height: 1.25; }
    .slide-subtitle { font-size: 17px; margin-top: 4px; }
    .header-logo-mini { width: 52px; height: 52px; background: #FFFFFF; border-radius: 10px; padding: 4px; border: 1px solid rgba(15,23,42,0.1); flex-shrink: 0; }
    .slide-body { flex: 1; padding: 12px 52px 18px 52px; display: flex; flex-direction: column; justify-content: center; overflow: hidden; }
    .slide-footer { display: flex; justify-content: space-between; align-items: center; padding: 10px 52px 16px 52px; font-size: 13px; color: #64748B; border-top: 1px solid rgba(15,23,42,0.08); flex-shrink: 0; }
    .slide-footer-dark { color: #94A3B8; border-top-color: rgba(255,255,255,0.14); }
    .slide-num { font-weight: 800; }

    /* Lists */
    .clean-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 14px; font-size: 22px; line-height: 1.5; }
    .clean-list li { display: flex; align-items: flex-start; gap: 12px; }
    .bullet-dot { width: 10px; height: 10px; border-radius: 999px; margin-top: 12px; flex-shrink: 0; }
    .compact-list { font-size: 18px; gap: 8px; margin-top: 12px; }

    /* Split with image */
    .split-body { display: grid; grid-template-columns: 1.25fr 0.95fr; gap: 28px; align-items: center; height: 100%; }
    .split-media { height: 420px; border: 1.5px solid; border-radius: 18px; padding: 12px; display: flex; align-items: center; justify-content: center; box-shadow: 0 10px 25px rgba(15,23,42,0.08); }
    .single-body { max-width: 96%; }

    /* Comparison VS */
    .vs-grid { display: grid; grid-template-columns: 1fr auto 1fr; gap: 20px; align-items: stretch; height: 100%; max-height: 440px; }
    .vs-card { border: 2px solid; border-radius: 18px; overflow: hidden; display: flex; flex-direction: column; }
    .vs-card-head { padding: 14px 20px; font-size: 20px; font-weight: 800; text-align: center; }
    .vs-card .clean-list { padding: 20px; font-size: 19px; gap: 12px; }
    .vs-badge { align-self: center; width: 64px; height: 64px; border-radius: 999px; display: flex; align-items: center; justify-content: center; font-size: 22px; font-weight: 800; box-shadow: 0 8px 20px rgba(0,0,0,0.18); }

    /* KPI Spotlight */
    .kpi-grid { display: grid; gap: 22px; align-items: stretch; }
    .kpi-card { border: 1.5px solid; border-radius: 18px; padding: 28px 22px; text-align: center; display: flex; flex-direction: column; justify-content: center; gap: 12px; min-height: 280px; }
    .kpi-number { font-size: 46px; font-weight: 800; line-height: 1.1; }
    .kpi-label { font-size: 19px; font-weight: 700; line-height: 1.45; }

    /* Bloom Ladder */
    .bloom-stack { display: flex; flex-direction: column; gap: 12px; }
    .bloom-rung { display: flex; align-items: center; gap: 14px; border: 2px solid; border-radius: 14px; padding: 12px 18px; }
    .bloom-num { width: 34px; height: 34px; border-radius: 10px; color: #FFFFFF; font-weight: 800; font-size: 17px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
    .bloom-text { font-size: 19px; font-weight: 700; }

    /* Flow Process */
    .flow-row { display: flex; align-items: stretch; justify-content: center; gap: 10px; }
    .flow-card { flex: 1; border: 2px solid; border-radius: 18px; padding: 22px 16px; display: flex; flex-direction: column; align-items: center; text-align: center; gap: 14px; }
    .flow-circle { width: 44px; height: 44px; border-radius: 999px; font-size: 20px; font-weight: 800; display: flex; align-items: center; justify-content: center; }
    .flow-text { font-size: 18px; font-weight: 700; line-height: 1.45; }
    .flow-arrow { display: flex; align-items: center; font-size: 28px; font-weight: 800; }

    /* Pedagogical Sequence Arc */
    .arc-wrap { position: relative; display: flex; flex-direction: column; gap: 14px; }
    .arc-rail { position: absolute; top: 22px; left: 8%; right: 8%; height: 6px; border-radius: 999px; opacity: 0.85; }
    .arc-grid { position: relative; z-index: 1; display: grid; gap: 14px; align-items: stretch; }
    .arc-col { display: flex; flex-direction: column; align-items: center; gap: 12px; }
    .arc-medal { width: 46px; height: 46px; border-radius: 999px; color: #FFFFFF; font-size: 18px; font-weight: 800; display: flex; align-items: center; justify-content: center; border: 3px solid #FFFFFF; box-shadow: 0 4px 12px rgba(0,0,0,0.16); }
    .arc-card { width: 100%; flex: 1; border: 2px solid; border-radius: 16px; overflow: hidden; display: flex; flex-direction: column; }
    .arc-card-head { padding: 10px 12px; font-size: 16px; font-weight: 800; color: #FFFFFF; text-align: center; }
    .arc-card-body { padding: 14px; font-size: 16px; font-weight: 600; line-height: 1.5; }

    /* Evidence & Pillars */
    .pillars-wrap { display: flex; flex-direction: column; gap: 12px; height: 100%; max-height: 455px; }
    .pillars-crown { border: 2px solid; border-radius: 14px; padding: 12px 20px; text-align: center; font-size: 20px; font-weight: 800; color: #FFFFFF; }
    .pillars-grid { flex: 1; display: grid; gap: 16px; align-items: stretch; }
    .pillar-card { border: 2px solid; border-radius: 16px; overflow: hidden; display: flex; flex-direction: column; }
    .pillar-cap { height: 10px; width: 100%; }
    .pillar-head { display: flex; align-items: center; gap: 10px; padding: 14px 14px 8px 14px; }
    .pillar-num { width: 30px; height: 30px; border-radius: 999px; color: #FFFFFF; font-weight: 800; font-size: 15px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
    .pillar-title { font-size: 17px; font-weight: 800; }
    .pillar-body { padding: 4px 14px 14px 14px; font-size: 16px; font-weight: 600; line-height: 1.5; }
    .pillars-plinth { border-radius: 10px; padding: 8px 16px; text-align: center; font-size: 15px; font-weight: 800; color: #0B1F3A; }

    /* Cause & Effect */
    .ce-wrap { display: flex; flex-direction: column; gap: 14px; }
    .ce-head-row, .ce-row { display: grid; grid-template-columns: 1fr 56px 1fr; gap: 14px; align-items: center; }
    .ce-head { border-radius: 12px; padding: 11px 16px; color: #FFFFFF; font-size: 18px; font-weight: 800; text-align: center; }
    .ce-rows { display: flex; flex-direction: column; gap: 12px; }
    .ce-cause, .ce-effect { border: 2px solid; border-radius: 14px; padding: 14px 18px; font-size: 18px; font-weight: 700; line-height: 1.45; }
    .ce-arrow { height: 38px; border-radius: 999px; color: #0B1F3A; font-size: 18px; font-weight: 800; display: flex; align-items: center; justify-content: center; }

    /* Quote Spotlight */
    .quote-wrap { display: flex; flex-direction: column; gap: 18px; }
    .quote-box { border: 2.5px solid; border-radius: 22px; padding: 34px 40px; text-align: center; }
    .quote-mark { font-family: 'Amiri', serif; font-size: 64px; line-height: 0.6; margin-bottom: 12px; }
    .quote-text { font-family: 'Amiri', 'Cairo', serif; font-size: 32px; font-weight: 700; margin: 0; line-height: 1.55; }
    .quote-source { font-size: 18px; font-weight: 700; margin-top: 14px; }
    .quote-notes { font-size: 18px; gap: 8px; }

    /* Timeline */
    .timeline-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 16px; }
    .timeline-card { border: 1.5px solid; border-radius: 16px; padding: 18px; display: flex; flex-direction: column; gap: 10px; }
    .timeline-dot { width: 32px; height: 32px; border-radius: 999px; color: #FFFFFF; font-weight: 800; font-size: 15px; display: flex; align-items: center; justify-content: center; }
    .timeline-head { font-size: 17px; font-weight: 800; }
    .timeline-body { font-size: 15px; line-height: 1.45; }

    /* Cards Grid */
    .cards-grid { display: grid; gap: 16px; }
    .grid-card { border: 1.5px solid; border-radius: 16px; padding: 18px; display: flex; align-items: flex-start; gap: 12px; }
    .grid-card-num { width: 30px; height: 30px; border-radius: 8px; font-size: 15px; font-weight: 800; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
    .grid-card-text { font-size: 18px; font-weight: 600; line-height: 1.45; }

    /* Table */
    .slide-table { width: 100%; border-collapse: collapse; border-radius: 12px; overflow: hidden; font-size: 17px; }
    .slide-table th, .slide-table td { border: 1px solid #CBD5E1; padding: 10px 14px; text-align: start; }
    .slide-table tbody tr:nth-child(even) { background: rgba(148,163,184,0.12); }
  </style>
</head>
<body>
  ${slidesHtml}
</body>
</html>`;
}

export function exportPresentationToPdf(
  project: LessonProject,
  options: PresentationPdfExportOptions = {}
): void {
  const html = buildPresentationPdfHtml(project, options);
  printHtmlViaHiddenIframe(html, {
    fontWaitMs: 1400,
    printDelayMs: 180,
    cleanupDelayMs: 2200,
  });
}
