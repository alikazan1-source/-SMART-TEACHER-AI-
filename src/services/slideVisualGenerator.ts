import type { DesignConfig, PresentationSlide, SlideChartData } from '../types/lesson';
import {
  recommendIconIdForSlide,
  renderLibraryIllustrationSvg,
} from '../data/slideVisualLibrary';

export type VisualMotif =
  | 'islamic_heritage'
  | 'scales_justice'
  | 'nature_science'
  | 'atom_physics'
  | 'earth_geography'
  | 'pathway_objectives'
  | 'inquiry_classroom'
  | 'answer_verified'
  | 'mindmap_summary'
  | 'closing_growth';

/**
 * Sanitizes any SVG string (including AI-generated SVGs) so it is strictly XSS-safe
 * and renders reliably in both browsers and @resvg/resvg-js PNG rasterization.
 */
export function sanitizeIllustrationSvg(rawSvg: string | undefined): string {
  if (!rawSvg || typeof rawSvg !== 'string') return '';
  const match = rawSvg.match(/<svg[\s\S]*?<\/svg>/i);
  if (!match) return '';
  let svg = match[0];
  // Remove unsafe tags, event handlers, and external/active URI schemes
  svg = svg
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<object[\s\S]*?<\/object>/gi, '')
    .replace(/<embed[\s\S]*?(?:<\/embed>|\/>|>)/gi, '')
    .replace(/<image[\s\S]*?(?:<\/image>|\/>|>)/gi, '')
    .replace(/<use[\s\S]*?(?:<\/use>|\/>|>)/gi, '')
    .replace(/<(?:animate|animateTransform|animateMotion|set)\b[\s\S]*?(?:<\/(?:animate|animateTransform|animateMotion|set)>|\/>|>)/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s(?:xlink:)?href\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(?:javascript|vbscript|data)\s*:/gi, '');

  if (!/viewBox=/i.test(svg)) {
    svg = svg.replace(/<svg/i, '<svg viewBox="0 0 600 420"');
  }
  if (!/xmlns=/i.test(svg)) {
    svg = svg.replace(/<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  return svg;
}

/**
 * Infers the most fitting editorial illustration motif directly from the slide's
 * narrative text, subject, citations, and pedagogical role.
 */
export function detectSlideVisualMotif(slide: PresentationSlide, subject = ''): VisualMotif {
  const combined = [
    subject,
    slide.title,
    slide.subtitle || '',
    slide.sacredCitation || '',
    ...(slide.bullets || []),
    slide.callout || '',
    slide.visualDirection?.mediaDescription || '',
    slide.visualDirection?.imagePrompt || '',
  ]
    .join(' ')
    .toLowerCase();

  if (slide.layout === 'answer_feedback' || slide.slideRole === 'answer_feedback') {
    return 'answer_verified';
  }
  if (slide.slideRole === 'closing_answer') {
    return 'closing_growth';
  }
  if (slide.layout === 'objectives' || slide.slideRole === 'objectives') {
    return 'pathway_objectives';
  }
  if (slide.layout === 'summary' || slide.slideRole === 'summary') {
    return 'mindmap_summary';
  }
  if (/(ميزان|عدل|أمانة|حقوق|إنصاف|مسؤولية|قانون|توازن|justice|scale|trust|balance)/i.test(combined)) {
    return 'scales_justice';
  }
  if (/(نبات|شجر|ورقة|بناء ضوئي|كلوروفيل|بلاستيد|ثغور|أكسجين|زراعة|بيئة|غابة|photosynthesis|plant|leaf|tree|nature)/i.test(combined)) {
    return 'nature_science';
  }
  if (/(ذرة|كيمياء|فيزياء|مختبر|تفاعل|كهرباء|مغناطيس|طاقة|معادلة|تجربة|atom|chemistry|physics|lab|energy)/i.test(combined)) {
    return 'atom_physics';
  }
  if (/(قرآن|سورة|آية|حديث|مسجد|صلاة|زكاة|صيام|حج|بر الوالدين|إسلام|دين|عقيدة|فقه|أخلاق|سيرة|توحيد|islamic|quran|mosque)/i.test(combined)) {
    return 'islamic_heritage';
  }
  if (/(أرض|خريطة|جغرافيا|مناخ|قارة|وطن|مجتمع|تاريخ|حضارة|عالم|globe|earth|map|geography|history)/i.test(combined)) {
    return 'earth_geography';
  }
  if (slide.layout === 'activity' || slide.layout === 'quiz' || slide.slideRole === 'inquiry_activity') {
    return 'inquiry_classroom';
  }
  return 'islamic_heritage';
}

/**
 * Generates a high-craft, text-free, editorial vector illustration SVG (600x420)
 * inspired by the slide's narrative content, subject, and palette.
 * Safe for direct browser display AND crisp 2x PNG rasterization into PowerPoint (.pptx).
 */
export function buildContextualIllustrationSvg(
  slide: PresentationSlide,
  subject = '',
  design?: Partial<DesignConfig>
): string {
  const isAnswer =
    slide.layout === 'answer_feedback' ||
    slide.slideRole === 'answer_feedback' ||
    slide.slideRole === 'closing_answer';

  const primary = isAnswer ? '#0F766E' : design?.primaryColor || '#0B1F3A';
  const primaryDark = isAnswer ? '#064E3B' : '#071426';
  const accent = design?.accentColor || '#C6A253';
  const accentSoft = isAnswer ? '#A7F3D0' : '#F3E5C2';
  const bgTop = isAnswer ? '#ECFDF5' : '#F7F9FC';
  const bgBottom = isAnswer ? '#D1FAE5' : '#EDF2F8';

  const motif = detectSlideVisualMotif(slide, subject);

  let artwork = '';

  switch (motif) {
    case 'islamic_heritage':
      artwork = `
        <!-- Archway & Soft Geometric Halo -->
        <circle cx="300" cy="185" r="132" fill="url(#accentGlow)" opacity="0.28"/>
        <path d="M175 350 L175 185 Q175 82 300 48 Q425 82 425 185 L425 350 Z" fill="none" stroke="${accent}" stroke-width="3" opacity="0.55"/>
        <path d="M195 350 L195 190 Q195 104 300 72 Q405 104 405 190 L405 350 Z" fill="${primary}" opacity="0.06"/>
        <!-- Eight-point Geometric Star Emblem -->
        <g transform="translate(300,122)">
          <rect x="-24" y="-24" width="48" height="48" rx="4" fill="${accent}" opacity="0.9"/>
          <rect x="-24" y="-24" width="48" height="48" rx="4" fill="${accent}" opacity="0.9" transform="rotate(45)"/>
          <circle cx="0" cy="0" r="13" fill="${primary}"/>
          <circle cx="0" cy="0" r="5" fill="#FFFFFF"/>
        </g>
        <!-- Illuminated Open Book / Manuscript -->
        <g transform="translate(300,262)">
          <ellipse cx="0" cy="64" rx="145" ry="14" fill="${primary}" opacity="0.12"/>
          <path d="M-135 42 L-14 54 L0 44 L14 54 L135 42 L118 -32 Q58 -42 0 -18 Q-58 -42 -118 -32 Z" fill="${primary}"/>
          <path d="M-120 34 L-8 44 L-8 -22 Q-60 -42 -108 -26 Z" fill="#FFFFFF" stroke="${accent}" stroke-width="2"/>
          <path d="M120 34 L8 44 L8 -22 Q60 -42 108 -26 Z" fill="#FFFDF8" stroke="${accent}" stroke-width="2"/>
          <line x1="-92" y1="-6" x2="-26" y2="2" stroke="${primary}" stroke-width="3.5" stroke-linecap="round" opacity="0.35"/>
          <line x1="-92" y1="9" x2="-30" y2="17" stroke="${primary}" stroke-width="3.5" stroke-linecap="round" opacity="0.25"/>
          <line x1="-88" y1="23" x2="-38" y2="29" stroke="${accent}" stroke-width="3.5" stroke-linecap="round" opacity="0.7"/>
          <line x1="26" y1="2" x2="92" y2="-6" stroke="${primary}" stroke-width="3.5" stroke-linecap="round" opacity="0.35"/>
          <line x1="30" y1="17" x2="92" y2="9" stroke="${primary}" stroke-width="3.5" stroke-linecap="round" opacity="0.25"/>
          <line x1="38" y1="29" x2="88" y2="23" stroke="${accent}" stroke-width="3.5" stroke-linecap="round" opacity="0.7"/>
          <rect x="-4" y="-22" width="8" height="68" rx="4" fill="${accent}"/>
        </g>
        <!-- Warm Radiance Rays -->
        <g stroke="${accent}" stroke-width="2.5" stroke-linecap="round" opacity="0.55">
          <line x1="300" y1="205" x2="300" y2="178"/>
          <line x1="260" y1="212" x2="245" y2="188"/>
          <line x1="340" y1="212" x2="355" y2="188"/>
        </g>`;
      break;

    case 'scales_justice':
      artwork = `
        <circle cx="300" cy="205" r="142" fill="url(#accentGlow)" opacity="0.25"/>
        <!-- Pedestal Base -->
        <ellipse cx="300" cy="348" rx="135" ry="14" fill="${primary}" opacity="0.12"/>
        <rect x="230" y="322" width="140" height="22" rx="11" fill="${primary}"/>
        <rect x="255" y="302" width="90" height="22" rx="8" fill="${primaryDark}"/>
        <!-- Vertical Pillar -->
        <rect x="292" y="106" width="16" height="198" rx="8" fill="${primary}"/>
        <circle cx="300" cy="96" r="18" fill="${accent}"/>
        <circle cx="300" cy="96" r="7" fill="#FFFFFF"/>
        <!-- Balance Beam -->
        <rect x="135" y="122" width="330" height="12" rx="6" fill="${accent}"/>
        <circle cx="155" cy="128" r="8" fill="${primary}"/>
        <circle cx="445" cy="128" r="8" fill="${primary}"/>
        <!-- Left Scale Pan -->
        <line x1="155" y1="136" x2="112" y2="232" stroke="${primary}" stroke-width="3" opacity="0.65"/>
        <line x1="155" y1="136" x2="198" y2="232" stroke="${primary}" stroke-width="3" opacity="0.65"/>
        <path d="M98 232 Q155 282 212 232 Z" fill="${primary}"/>
        <rect x="96" y="226" width="118" height="10" rx="5" fill="${accent}"/>
        <circle cx="155" cy="212" r="15" fill="${accentSoft}" stroke="${accent}" stroke-width="3"/>
        <!-- Right Scale Pan -->
        <line x1="445" y1="136" x2="402" y2="232" stroke="${primary}" stroke-width="3" opacity="0.65"/>
        <line x1="445" y1="136" x2="488" y2="232" stroke="${primary}" stroke-width="3" opacity="0.65"/>
        <path d="M388 232 Q445 282 502 232 Z" fill="${primary}"/>
        <rect x="386" y="226" width="118" height="10" rx="5" fill="${accent}"/>
        <circle cx="445" cy="212" r="15" fill="${accentSoft}" stroke="${accent}" stroke-width="3"/>`;
      break;

    case 'nature_science':
      artwork = `
        <!-- Sun Orb & Golden Light Rays -->
        <circle cx="470" cy="95" r="52" fill="${accent}" opacity="0.22"/>
        <circle cx="470" cy="95" r="34" fill="${accent}"/>
        <g stroke="${accent}" stroke-width="4" stroke-linecap="round" opacity="0.65">
          <line x1="425" y1="132" x2="365" y2="178"/>
          <line x1="445" y1="145" x2="405" y2="200"/>
          <line x1="408" y1="108" x2="345" y2="132"/>
        </g>
        <!-- Botanical Leaf & Chloroplast Cells -->
        <ellipse cx="265" cy="356" rx="145" ry="14" fill="${primary}" opacity="0.1"/>
        <path d="M115 335 Q135 160 320 120 Q415 100 420 175 Q410 315 245 340 Q168 350 115 335 Z" fill="#0F766E"/>
        <path d="M115 335 Q245 255 415 142" fill="none" stroke="${accentSoft}" stroke-width="5" stroke-linecap="round"/>
        <path d="M195 288 Q210 225 255 190" fill="none" stroke="${accentSoft}" stroke-width="3" stroke-linecap="round" opacity="0.7"/>
        <path d="M265 242 Q315 245 352 225" fill="none" stroke="${accentSoft}" stroke-width="3" stroke-linecap="round" opacity="0.7"/>
        <path d="M235 262 Q255 300 295 305" fill="none" stroke="${accentSoft}" stroke-width="3" stroke-linecap="round" opacity="0.7"/>
        <!-- Rising Oxygen Bubbles -->
        <circle cx="155" cy="145" r="14" fill="#FFFFFF" stroke="#0F766E" stroke-width="3" opacity="0.88"/>
        <circle cx="192" cy="108" r="10" fill="#FFFFFF" stroke="${accent}" stroke-width="3" opacity="0.88"/>
        <circle cx="132" cy="102" r="7" fill="#0F766E" opacity="0.35"/>
        <!-- Water Droplets -->
        <path d="M462 245 C462 245 486 278 486 294 A24 24 0 1 1 438 294 C438 278 462 245 462 245 Z" fill="${primary}" opacity="0.85"/>
        <circle cx="454" cy="296" r="5" fill="#FFFFFF" opacity="0.65"/>`;
      break;

    case 'atom_physics':
      artwork = `
        <circle cx="300" cy="210" r="145" fill="url(#accentGlow)" opacity="0.22"/>
        <!-- Atomic Orbitals -->
        <g transform="translate(300,205)">
          <ellipse cx="0" cy="0" rx="145" ry="52" fill="none" stroke="${primary}" stroke-width="4" opacity="0.75"/>
          <ellipse cx="0" cy="0" rx="145" ry="52" fill="none" stroke="${accent}" stroke-width="4" transform="rotate(60)" opacity="0.85"/>
          <ellipse cx="0" cy="0" rx="145" ry="52" fill="none" stroke="#0F766E" stroke-width="4" transform="rotate(-60)" opacity="0.75"/>
          <!-- Nucleus -->
          <circle cx="0" cy="0" r="30" fill="${primary}"/>
          <circle cx="-9" cy="-8" r="9" fill="${accent}"/>
          <circle cx="10" cy="8" r="8" fill="#10B981"/>
          <circle cx="8" cy="-10" r="6" fill="#FFFFFF" opacity="0.75"/>
          <!-- Orbiting Electrons -->
          <circle cx="145" cy="0" r="10" fill="${accent}"/>
          <circle cx="-72" cy="124" r="10" fill="#0F766E"/>
          <circle cx="-72" cy="-124" r="10" fill="${primary}"/>
        </g>`;
      break;

    case 'earth_geography':
      artwork = `
        <circle cx="300" cy="210" r="145" fill="url(#accentGlow)" opacity="0.25"/>
        <ellipse cx="300" cy="358" rx="125" ry="12" fill="${primary}" opacity="0.1"/>
        <!-- Globe Sphere -->
        <circle cx="300" cy="205" r="118" fill="${primary}"/>
        <ellipse cx="300" cy="205" rx="56" ry="118" fill="none" stroke="${accent}" stroke-width="2.5" opacity="0.75"/>
        <ellipse cx="300" cy="205" rx="118" ry="44" fill="none" stroke="${accent}" stroke-width="2.5" opacity="0.75"/>
        <line x1="182" y1="205" x2="418" y2="205" stroke="#FFFFFF" stroke-width="2" opacity="0.45"/>
        <line x1="300" y1="87" x2="300" y2="323" stroke="#FFFFFF" stroke-width="2" opacity="0.45"/>
        <!-- Stylized Continents -->
        <path d="M242 150 Q275 135 305 152 Q320 175 292 194 Q256 196 242 150 Z" fill="#10B981" opacity="0.85"/>
        <path d="M318 212 Q355 202 375 232 Q364 268 325 262 Q308 242 318 212 Z" fill="${accent}" opacity="0.9"/>
        <!-- Orbital Ring & Location Pins -->
        <circle cx="438" cy="115" r="22" fill="#FFFFFF" stroke="${accent}" stroke-width="3"/>
        <polygon points="438,99 445,115 438,131 431,115" fill="${primary}"/>`;
      break;

    case 'pathway_objectives':
      artwork = `
        <!-- Ascending Graduated Learning Path -->
        <path d="M75 330 Q180 315 245 245 T420 155 T515 88" fill="none" stroke="${accent}" stroke-width="6" stroke-dasharray="10 8" stroke-linecap="round"/>
        <!-- Step Pillars -->
        <rect x="95" y="285" width="76" height="65" rx="12" fill="${primary}" opacity="0.72"/>
        <rect x="205" y="230" width="76" height="120" rx="12" fill="${primary}" opacity="0.85"/>
        <rect x="315" y="175" width="76" height="175" rx="12" fill="${primary}"/>
        <rect x="425" y="118" width="76" height="232" rx="12" fill="#0F766E"/>
        <!-- Milestone Markers -->
        <circle cx="133" cy="285" r="14" fill="${accent}" stroke="#FFFFFF" stroke-width="4"/>
        <circle cx="243" cy="230" r="14" fill="${accent}" stroke="#FFFFFF" stroke-width="4"/>
        <circle cx="353" cy="175" r="14" fill="${accent}" stroke="#FFFFFF" stroke-width="4"/>
        <circle cx="463" cy="118" r="18" fill="${accent}" stroke="#FFFFFF" stroke-width="4"/>
        <polygon points="463,62 470,79 488,80 474,91 478,108 463,98 448,108 452,91 438,80 456,79" fill="${accent}"/>`;
      break;

    case 'inquiry_classroom':
      artwork = `
        <circle cx="300" cy="185" r="138" fill="url(#accentGlow)" opacity="0.28"/>
        <!-- Collaborative Idea Cards -->
        <rect x="85" y="220" width="135" height="105" rx="14" fill="#FFFFFF" stroke="${primary}" stroke-width="3"/>
        <rect x="103" y="242" width="72" height="10" rx="5" fill="${accent}"/>
        <rect x="103" y="264" width="98" height="8" rx="4" fill="${primary}" opacity="0.22"/>
        <rect x="103" y="282" width="84" height="8" rx="4" fill="${primary}" opacity="0.22"/>

        <rect x="380" y="220" width="135" height="105" rx="14" fill="#FFFFFF" stroke="${accent}" stroke-width="3"/>
        <rect x="398" y="242" width="72" height="10" rx="5" fill="${primary}"/>
        <rect x="398" y="264" width="98" height="8" rx="4" fill="${primary}" opacity="0.22"/>
        <rect x="398" y="282" width="84" height="8" rx="4" fill="${primary}" opacity="0.22"/>

        <!-- Central Inquiry Lightbulb & Magnifier -->
        <circle cx="300" cy="160" r="64" fill="${primary}"/>
        <path d="M274 152 A26 26 0 1 1 326 152 C326 168 314 176 312 190 L288 190 C286 176 274 168 274 152 Z" fill="${accent}"/>
        <rect x="288" y="196" width="24" height="8" rx="4" fill="#FFFFFF"/>
        <rect x="292" y="208" width="16" height="6" rx="3" fill="${accentSoft}"/>
        <!-- Connecting Inquiry Arcs -->
        <path d="M220 262 Q260 250 280 222" fill="none" stroke="${accent}" stroke-width="3.5" stroke-dasharray="6 5"/>
        <path d="M380 262 Q340 250 320 222" fill="none" stroke="${accent}" stroke-width="3.5" stroke-dasharray="6 5"/>`;
      break;

    case 'answer_verified':
      artwork = `
        <circle cx="300" cy="205" r="142" fill="#10B981" opacity="0.14"/>
        <!-- Verified Evidence Shield -->
        <path d="M300 66 L418 112 L418 214 C418 286 364 334 300 356 C236 334 182 286 182 214 L182 112 Z" fill="#0F766E"/>
        <path d="M300 84 L400 124 L400 212 C400 272 354 314 300 334 C246 314 200 272 200 212 L200 124 Z" fill="none" stroke="${accent}" stroke-width="3"/>
        <!-- Crisp Checkmark Emblem -->
        <path d="M248 208 L286 246 L360 166" fill="none" stroke="#FFFFFF" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/>
        <!-- Floating Supporting Evidence Dots -->
        <circle cx="122" cy="155" r="14" fill="${accent}" opacity="0.85"/>
        <circle cx="478" cy="155" r="14" fill="${accent}" opacity="0.85"/>
        <circle cx="138" cy="285" r="9" fill="#0F766E" opacity="0.45"/>
        <circle cx="462" cy="285" r="9" fill="#0F766E" opacity="0.45"/>`;
      break;

    case 'mindmap_summary':
      artwork = `
        <!-- Connecting Lines -->
        <g stroke="${accent}" stroke-width="4" stroke-linecap="round">
          <line x1="300" y1="210" x2="145" y2="118"/>
          <line x1="300" y1="210" x2="455" y2="118"/>
          <line x1="300" y1="210" x2="145" y2="302"/>
          <line x1="300" y1="210" x2="455" y2="302"/>
        </g>
        <!-- Four Satellite Concept Nodes -->
        <circle cx="145" cy="118" r="44" fill="#FFFFFF" stroke="${primary}" stroke-width="4"/>
        <circle cx="145" cy="118" r="16" fill="${accent}"/>
        <circle cx="455" cy="118" r="44" fill="#FFFFFF" stroke="${primary}" stroke-width="4"/>
        <circle cx="455" cy="118" r="16" fill="#0F766E"/>
        <circle cx="145" cy="302" r="44" fill="#FFFFFF" stroke="${primary}" stroke-width="4"/>
        <circle cx="145" cy="302" r="16" fill="#0F766E"/>
        <circle cx="455" cy="302" r="44" fill="#FFFFFF" stroke="${primary}" stroke-width="4"/>
        <circle cx="455" cy="302" r="16" fill="${accent}"/>
        <!-- Central Synthesis Core -->
        <circle cx="300" cy="210" r="64" fill="${primary}"/>
        <circle cx="300" cy="210" r="48" fill="none" stroke="${accent}" stroke-width="3" stroke-dasharray="6 5"/>
        <polygon points="300,178 328,210 300,242 272,210" fill="${accent}"/>`;
      break;

    case 'closing_growth':
    default:
      artwork = `
        <circle cx="300" cy="205" r="142" fill="#10B981" opacity="0.16"/>
        <!-- Radiant Achievement Crest -->
        <circle cx="300" cy="186" r="88" fill="#0F766E"/>
        <circle cx="300" cy="186" r="72" fill="none" stroke="${accent}" stroke-width="3.5"/>
        <polygon points="300,128 315,164 354,167 324,192 333,230 300,209 267,230 276,192 246,167 285,164" fill="${accent}"/>
        <!-- Ribbon Tails -->
        <polygon points="248,256 286,266 266,348 242,324 218,342" fill="${primary}"/>
        <polygon points="352,256 314,266 334,348 358,324 382,342" fill="${primary}"/>`;
      break;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 420" width="600" height="420">
  <defs>
    <linearGradient id="canvasGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${bgTop}"/>
      <stop offset="100%" stop-color="${bgBottom}"/>
    </linearGradient>
    <radialGradient id="accentGlow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="${accent}" stop-opacity="0.75"/>
      <stop offset="100%" stop-color="${accent}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect x="0" y="0" width="600" height="420" rx="24" fill="url(#canvasGrad)"/>
  <g opacity="0.06" stroke="${primary}" stroke-width="1">
    <line x1="0" y1="84" x2="600" y2="84"/>
    <line x1="0" y1="168" x2="600" y2="168"/>
    <line x1="0" y1="252" x2="600" y2="252"/>
    <line x1="0" y1="336" x2="600" y2="336"/>
    <line x1="120" y1="0" x2="120" y2="420"/>
    <line x1="240" y1="0" x2="240" y2="420"/>
    <line x1="360" y1="0" x2="360" y2="420"/>
    <line x1="480" y1="0" x2="480" y2="420"/>
  </g>
  ${artwork}
  <rect x="10" y="10" width="580" height="400" rx="18" fill="none" stroke="${accent}" stroke-width="2" opacity="0.4"/>
</svg>`;
}

/**
 * Validates and normalizes chartData so native PowerPoint charts never receive mismatched arrays.
 */
export function normalizeSlideChartData(chart?: SlideChartData): SlideChartData | undefined {
  if (!chart || !Array.isArray(chart.labels) || !Array.isArray(chart.values)) return undefined;
  const pairs: { label: string; value: number }[] = [];
  const len = Math.min(chart.labels.length, chart.values.length, 6);
  for (let i = 0; i < len; i++) {
    const lbl = String(chart.labels[i] || '').trim();
    const val = Number(chart.values[i]);
    if (lbl && Number.isFinite(val) && val >= 0) {
      pairs.push({ label: lbl.slice(0, 32), value: Math.round(val * 10) / 10 });
    }
  }
  if (pairs.length < 2) return undefined;
  const validTypes = new Set<SlideChartData['type']>(['bar', 'pie', 'doughnut', 'line']);
  return {
    type: validTypes.has(chart.type) ? chart.type : 'bar',
    title: String(chart.title || '').trim() || 'رسم بياني توضيحي',
    labels: pairs.map((p) => p.label),
    values: pairs.map((p) => p.value),
    seriesName: chart.seriesName?.trim() || 'القيمة',
    unit: chart.unit?.trim(),
  };
}

/**
 * Guarantees that every presentation deck contains at least one meaningful illustrative chart
 * (e.g., on the Summary slide showing concept weights/progression) AND contextual visual artwork
 * on key narrative slides so PowerPoint exports always include both illustrations and charts.
 */
export function enrichDeckWithVisualsAndCharts(
  slides: PresentationSlide[],
  ctx: { title: string; subject: string; language: 'ar' | 'en' },
  design?: Partial<DesignConfig>
): PresentationSlide[] {
  const isRtl = ctx.language !== 'en';
  const normalized = slides.map((s) => {
    const cleanChart = normalizeSlideChartData(s.chartData);
    const cleanSvg = sanitizeIllustrationSvg(s.illustrationSvg);
    return {
      ...s,
      chartData: cleanChart,
      illustrationSvg: cleanSvg || undefined,
    };
  });

  // Ensure at least one illustrative chart exists in the deck (preferring the Summary slide)
  const hasAnyChart = normalized.some((s) => Boolean(s.chartData));
  if (!hasAnyChart && normalized.length > 0) {
    const summaryIdx = normalized.findIndex((s) => s.slideRole === 'summary' || s.layout === 'summary');
    const targetIdx = summaryIdx >= 0 ? summaryIdx : Math.max(0, normalized.length - 3);
    const targetSlide = normalized[targetIdx];
    const sourceLabels = (targetSlide.bullets || [])
      .slice(0, 4)
      .map((b, i) => {
        const short = b.split(/[:،.\-–]/)[0]?.trim() || b;
        const words = short.split(/\s+/).slice(0, 3).join(' ');
        return words || (isRtl ? `المحور ${i + 1}` : `Concept ${i + 1}`);
      });

    if (sourceLabels.length >= 2) {
      const equalShare = Math.round(100 / sourceLabels.length);
      const values = sourceLabels.map((_, idx) =>
        idx === sourceLabels.length - 1 ? 100 - equalShare * (sourceLabels.length - 1) : equalShare
      );
      normalized[targetIdx] = {
        ...targetSlide,
        chartData: {
          type: 'doughnut',
          title: isRtl ? 'توزيع محاور وخلاصة الدرس' : 'Lesson Concepts Distribution',
          labels: sourceLabels,
          values,
          seriesName: isRtl ? 'الأهمية النسبية (%)' : 'Relative Weight (%)',
          unit: '%',
        },
      };
    }
  }

  // Ensure contextual editorial SVG illustrations and matching SVG icons exist for all visual slides
  return normalized.map((s) => {
    const isAnswer =
      s.layout === 'answer_feedback' ||
      s.slideRole === 'answer_feedback' ||
      s.slideRole === 'closing_answer';
    const assignedIconId = s.iconId || recommendIconIdForSlide(s, ctx.subject);

    if (s.imageDataUrl) {
      return { ...s, iconId: assignedIconId };
    }
    if (s.visualAssetId) {
      const librarySvg = renderLibraryIllustrationSvg(s.visualAssetId, design, isAnswer);
      return {
        ...s,
        iconId: assignedIconId,
        illustrationSvg: librarySvg || s.illustrationSvg || buildContextualIllustrationSvg(s, ctx.subject, design),
      };
    }
    if (s.illustrationSvg) {
      return { ...s, iconId: assignedIconId };
    }
    return {
      ...s,
      iconId: assignedIconId,
      illustrationSvg: buildContextualIllustrationSvg(s, ctx.subject, design),
      illustrationCaption:
        s.illustrationCaption || s.visualDirection?.mediaDescription || s.subtitle || s.title,
    };
  });
}
