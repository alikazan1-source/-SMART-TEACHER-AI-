import type {
  DesignConfig,
  PresentationTemplateId,
  SlideTemplateLayoutStyle,
} from '../types/lesson';
import { DESIGN_TEMPLATES, type DesignTemplatePreset } from '../data/templates';

const RECENT_TEMPLATES_STORAGE_KEY = 'smart_teacher_recent_presentation_templates_v1';
const AUTO_VARY_PREF_STORAGE_KEY = 'smart_teacher_auto_vary_presentation_templates_v1';
const MAX_RECENT_TEMPLATES = 8;

export interface TemplateVisualProfile {
  layoutStyle: SlideTemplateLayoutStyle;
  isLightCover: boolean;
  isDarkContent: boolean;
  coverVariant:
    | 'split_classic'
    | 'centered_ceremonial'
    | 'ribbon_editorial'
    | 'floating_card'
    | 'dark_spotlight'
    | 'magazine_hero';
  bulletVariant: 'clean_list' | 'framed_cards' | 'numbered_steps' | 'ribbon_rows';
  headerVariant: 'underline' | 'pill_banner' | 'ribbon_accent' | 'bold_block';
}

const DEFAULT_LAYOUT_STYLE_BY_ID: Record<PresentationTemplateId, SlideTemplateLayoutStyle> = {
  royal_navy: 'editorial_split',
  islamic_emerald_arch: 'centered_arch',
  najaf_turquoise_dome: 'centered_arch',
  andalusian_cream_arch: 'side_ribbon',
  islamic_lantern_minimal: 'editorial_split',
  modern_mint_infographic: 'modern_cards',
  pedagogical_infographic_pro: 'modern_cards',
  academic_ivory: 'editorial_split',
  modern_slate: 'side_ribbon',
  vibrant_youth: 'modern_cards',
  minimal_clean: 'magazine_bold',
  midnight_aurora: 'dark_spotlight',
  terracotta_heritage: 'side_ribbon',
  sapphire_geometric: 'magazine_bold',
  botanical_sage: 'modern_cards',
  crimson_editorial: 'centered_arch',
};

/**
 * Templates whose cover slides use a light/cream/white canvas and therefore
 * require dark high-contrast cover typography instead of white text.
 */
export function isLightCoverTemplate(templateId?: DesignConfig['templateId']): boolean {
  return (
    templateId === 'islamic_lantern_minimal' ||
    templateId === 'andalusian_cream_arch' ||
    templateId === 'modern_mint_infographic' ||
    templateId === 'pedagogical_infographic_pro' ||
    templateId === 'terracotta_heritage' ||
    templateId === 'botanical_sage' ||
    templateId === 'academic_ivory' ||
    templateId === 'vibrant_youth' ||
    templateId === 'minimal_clean'
  );
}

/**
 * Templates whose CONTENT slides use a deep dark canvas with luminous typography.
 */
export function isDarkContentTemplate(templateId?: DesignConfig['templateId']): boolean {
  return templateId === 'midnight_aurora';
}

export function resolveTemplateLayoutStyle(
  design?: Pick<DesignConfig, 'templateId' | 'layoutStyle'>
): SlideTemplateLayoutStyle {
  if (design?.layoutStyle) return design.layoutStyle;
  if (design?.templateId && DEFAULT_LAYOUT_STYLE_BY_ID[design.templateId]) {
    return DEFAULT_LAYOUT_STYLE_BY_ID[design.templateId];
  }
  return 'editorial_split';
}

export function getTemplateVisualProfile(
  design?: Pick<DesignConfig, 'templateId' | 'layoutStyle'>
): TemplateVisualProfile {
  const layoutStyle = resolveTemplateLayoutStyle(design);
  const isLightCover = isLightCoverTemplate(design?.templateId);
  const isDarkContent = isDarkContentTemplate(design?.templateId);

  switch (layoutStyle) {
    case 'centered_arch':
      return {
        layoutStyle,
        isLightCover,
        isDarkContent,
        coverVariant: 'centered_ceremonial',
        bulletVariant: 'framed_cards',
        headerVariant: 'pill_banner',
      };
    case 'side_ribbon':
      return {
        layoutStyle,
        isLightCover,
        isDarkContent,
        coverVariant: 'ribbon_editorial',
        bulletVariant: 'ribbon_rows',
        headerVariant: 'ribbon_accent',
      };
    case 'modern_cards':
      return {
        layoutStyle,
        isLightCover,
        isDarkContent,
        coverVariant: 'floating_card',
        bulletVariant: 'framed_cards',
        headerVariant: 'pill_banner',
      };
    case 'dark_spotlight':
      return {
        layoutStyle,
        isLightCover: false,
        isDarkContent: true,
        coverVariant: 'dark_spotlight',
        bulletVariant: 'framed_cards',
        headerVariant: 'bold_block',
      };
    case 'magazine_bold':
      return {
        layoutStyle,
        isLightCover,
        isDarkContent,
        coverVariant: 'magazine_hero',
        bulletVariant: 'numbered_steps',
        headerVariant: 'bold_block',
      };
    case 'editorial_split':
    default:
      return {
        layoutStyle: 'editorial_split',
        isLightCover,
        isDarkContent,
        coverVariant: 'split_classic',
        bulletVariant: 'clean_list',
        headerVariant: 'underline',
      };
  }
}

export function findDesignTemplateById(
  templateId?: DesignConfig['templateId']
): DesignTemplatePreset {
  return DESIGN_TEMPLATES.find((t) => t.id === templateId) || DESIGN_TEMPLATES[0];
}

// ============================================================================
// Anti-Repetition & Auto-Variety Rotation Engine (Browser-safe / Isomorphic)
// ============================================================================

export function getRecentUsedTemplateIds(): PresentationTemplateId[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(RECENT_TEMPLATES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const validIds = new Set(DESIGN_TEMPLATES.map((t) => t.id));
    return parsed.filter(
      (id): id is PresentationTemplateId => typeof id === 'string' && validIds.has(id as PresentationTemplateId)
    );
  } catch {
    return [];
  }
}

export function recordUsedTemplate(templateId?: PresentationTemplateId): void {
  if (typeof window === 'undefined' || !templateId) return;
  try {
    const current = getRecentUsedTemplateIds().filter((id) => id !== templateId);
    const next = [templateId, ...current].slice(0, MAX_RECENT_TEMPLATES);
    window.localStorage.setItem(RECENT_TEMPLATES_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore private-mode / storage quota restrictions
  }
}

export function getAutoVaryTemplatesPreference(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(AUTO_VARY_PREF_STORAGE_KEY);
    if (raw === null) return true; // Enabled by default so consecutive presentations never repeat
    return raw !== 'false';
  } catch {
    return true;
  }
}

export function setAutoVaryTemplatesPreference(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(AUTO_VARY_PREF_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage errors
  }
}

/**
 * Picks a visually distinct presentation template that has NOT been used recently
 * (and avoids repeating the same layoutStyle as the most recent/excluded template whenever possible).
 */
export function pickNextFreshTemplate(
  excludeIds: PresentationTemplateId[] = [],
  preferredCategory?: DesignTemplatePreset['category']
): DesignTemplatePreset {
  const recent = getRecentUsedTemplateIds();
  const excludeSet = new Set<PresentationTemplateId>(excludeIds);
  const recentSet = new Set<PresentationTemplateId>(recent.slice(0, 5));

  const lastUsedTemplate =
    (excludeIds[0] ? DESIGN_TEMPLATES.find((t) => t.id === excludeIds[0]) : undefined) ||
    (recent[0] ? DESIGN_TEMPLATES.find((t) => t.id === recent[0]) : undefined);
  const lastLayoutStyle = lastUsedTemplate?.layoutStyle;

  const basePool = preferredCategory
    ? DESIGN_TEMPLATES.filter((t) => t.category === preferredCategory)
    : DESIGN_TEMPLATES;
  const effectivePool = basePool.length > 0 ? basePool : DESIGN_TEMPLATES;

  // Priority 1: Never recently used AND different layoutStyle AND not excluded
  const tier1 = effectivePool.filter(
    (t) => !excludeSet.has(t.id) && !recentSet.has(t.id) && t.layoutStyle !== lastLayoutStyle
  );
  // Priority 2: Never recently used AND not excluded
  const tier2 = effectivePool.filter((t) => !excludeSet.has(t.id) && !recentSet.has(t.id));
  // Priority 3: Different layoutStyle AND not excluded
  const tier3 = effectivePool.filter((t) => !excludeSet.has(t.id) && t.layoutStyle !== lastLayoutStyle);
  // Priority 4: Any template not in excludeIds
  const tier4 = DESIGN_TEMPLATES.filter((t) => !excludeSet.has(t.id));

  const chosenPool =
    tier1.length > 0
      ? tier1
      : tier2.length > 0
      ? tier2
      : tier3.length > 0
      ? tier3
      : tier4.length > 0
      ? tier4
      : DESIGN_TEMPLATES;

  const idx = Math.floor(Math.random() * chosenPool.length);
  return chosenPool[idx] || DESIGN_TEMPLATES[0];
}

// ============================================================================
// 16:9 Vector Theme Backgrounds for ALL 14 Presentation Models
// ============================================================================

/**
 * Generates a crisp, 100% text-free 16:9 (1280x720) decorative vector theme background
 * unique to each of the 14 presentation templates.
 * Used identically in:
 * 1) Live 16:9 Slide Canvas Preview & Fullscreen Rehearsal Mode (SVG data URI)
 * 2) Native PowerPoint (.pptx) export (rasterized to high-DPI PNG via @resvg/resvg-js)
 * 3) Live miniature previews inside the Presentation Template Picker
 */
export function buildTemplateBackgroundSvg(
  design: Pick<DesignConfig, 'templateId' | 'primaryColor' | 'accentColor' | 'backgroundColor'>,
  isCover: boolean,
  isRtl = true
): string | null {
  const id = design.templateId;

  // 1. Royal Navy & Gold — Executive Architectural Corner Frames
  if (id === 'royal_navy') {
    const navy = design.primaryColor || '#0B1F3A';
    const gold = design.accentColor || '#C6A253';
    const canvas = design.backgroundColor || '#FFFFFF';

    if (isCover) {
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <defs>
    <linearGradient id="rnGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${navy}"/>
      <stop offset="100%" stop-color="#061224"/>
    </linearGradient>
  </defs>
  <rect width="1280" height="720" fill="url(#rnGrad)"/>
  <g opacity="0.08" stroke="${gold}" stroke-width="1" fill="none">
    <circle cx="${isRtl ? 140 : 1140}" cy="110" r="210"/>
    <circle cx="${isRtl ? 140 : 1140}" cy="110" r="280" stroke-dasharray="8 8"/>
    <circle cx="${isRtl ? 1150 : 130}" cy="620" r="190"/>
  </g>
  <!-- Executive Gold Double Frame -->
  <rect x="28" y="28" width="1224" height="664" rx="14" fill="none" stroke="${gold}" stroke-width="2" opacity="0.6"/>
  <rect x="40" y="40" width="1200" height="640" rx="10" fill="none" stroke="${gold}" stroke-width="0.8" opacity="0.35"/>
  <!-- Corner Gold Brackets -->
  <path d="M28 96 L28 28 L96 28 M1184 28 L1252 28 L1252 96 M28 624 L28 692 L96 692 M1184 692 L1252 692 L1252 624" fill="none" stroke="${gold}" stroke-width="5"/>
  <rect x="${isRtl ? 1232 : 34}" y="138" width="10" height="440" rx="5" fill="${gold}"/>
</svg>`;
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <rect width="1280" height="720" fill="${canvas}"/>
  <rect x="0" y="0" width="1280" height="14" fill="${navy}"/>
  <rect x="${isRtl ? 940 : 0}" y="14" width="340" height="4" fill="${gold}"/>
  <path d="M24 680 L24 698 L62 698 M1256 680 L1256 698 L1218 698" fill="none" stroke="${gold}" stroke-width="2.5" opacity="0.55"/>
</svg>`;
  }

  // 2. Islamic Emerald Arch
  if (id === 'islamic_emerald_arch') {
    const deepGreen = '#0D4A26';
    const midGreen = design.primaryColor || '#136B36';
    const lightGreen = '#1D8A48';
    const cream = '#FFFFFF';
    const gold = design.accentColor || '#D8BA75';

    if (isCover) {
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <defs>
    <radialGradient id="emGlow" cx="50%" cy="46%" r="58%">
      <stop offset="0%" stop-color="${lightGreen}"/>
      <stop offset="62%" stop-color="${midGreen}"/>
      <stop offset="100%" stop-color="${deepGreen}"/>
    </radialGradient>
  </defs>
  <rect width="1280" height="720" fill="url(#emGlow)"/>
  <circle cx="640" cy="360" r="240" fill="#FFFFFF" opacity="0.035"/>
  <circle cx="640" cy="360" r="370" fill="#FFFFFF" opacity="0.025"/>
  <circle cx="640" cy="360" r="500" fill="#FFFFFF" opacity="0.02"/>
  <g transform="translate(640,340)" opacity="0.11" fill="${deepGreen}">
    <rect x="-125" y="-125" width="250" height="250" rx="8"/>
    <rect x="-125" y="-125" width="250" height="250" rx="8" transform="rotate(45)"/>
    <circle cx="0" cy="0" r="78" fill="${midGreen}"/>
  </g>
  <g fill="#FFFFFF" opacity="0.65">
    <circle cx="205" cy="245" r="3"/><circle cx="315" cy="195" r="2.2"/><circle cx="435" cy="220" r="2.5"/>
    <circle cx="845" cy="215" r="2.5"/><circle cx="965" cy="190" r="3"/><circle cx="1065" cy="255" r="2.2"/>
    <circle cx="165" cy="355" r="2"/><circle cx="1125" cy="345" r="2.5"/>
  </g>
  <path d="M0 640 Q220 555 460 610 T920 595 T1280 630 L1280 720 L0 720 Z" fill="${deepGreen}" opacity="0.45"/>
  <g fill="${deepGreen}" opacity="0.92">
    <rect x="0" y="645" width="1280" height="75"/>
    <rect x="85" y="610" width="58" height="45"/><rect x="160" y="592" width="44" height="62"/>
    <rect x="235" y="615" width="70" height="40"/><rect x="335" y="600" width="54" height="55"/>
    <rect x="548" y="535" width="16" height="115"/>
    <polygon points="556,512 544,536 568,536"/>
    <rect x="716" y="535" width="16" height="115"/>
    <polygon points="724,512 712,536 736,536"/>
    <path d="M578 645 L578 605 Q640 545 702 605 L702 645 Z"/>
    <rect x="638" y="544" width="4" height="18"/>
    <rect x="840" y="608" width="64" height="47"/><rect x="935" y="595" width="50" height="60"/>
    <rect x="1015" y="615" width="68" height="40"/><rect x="1115" y="604" width="56" height="51"/>
  </g>
  <path d="M36 704 L36 188 Q36 146 82 146 L152 146 Q162 110 218 110 L410 110 Q545 106 640 48 Q735 106 870 110 L1062 110 Q1118 110 1128 146 L1198 146 Q1244 146 1244 188 L1244 704" fill="none" stroke="${cream}" stroke-width="5"/>
  <path d="M50 704 L50 194 Q50 160 88 160 L164 160 Q174 124 224 124 L414 124 Q548 120 640 64 Q732 120 866 124 L1056 124 Q1106 124 1116 160 L1192 160 Q1230 160 1230 194 L1230 704" fill="none" stroke="${gold}" stroke-width="2" opacity="0.9"/>
</svg>`;
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <rect width="1280" height="720" fill="${design.backgroundColor || '#F6FBF8'}"/>
  <rect x="0" y="0" width="1280" height="18" fill="${midGreen}"/>
  <path d="M24 700 L24 38 Q24 26 38 26 L1242 26 Q1256 26 1256 38 L1256 700" fill="none" stroke="${midGreen}" stroke-width="2" opacity="0.22"/>
  <g fill="${midGreen}" opacity="0.06">
    <path d="M565 720 L565 675 Q640 618 715 675 L715 720 Z"/>
    <rect x="538" y="618" width="12" height="102"/>
    <rect x="730" y="618" width="12" height="102"/>
    <rect x="0" y="694" width="1280" height="26"/>
  </g>
</svg>`;
  }

  // 3. Islamic Lantern Minimal
  if (id === 'islamic_lantern_minimal') {
    const ink = design.primaryColor || '#0E1F33';
    const accent = design.accentColor || '#334155';
    const lanternX = isRtl ? 210 : 1070;

    if (isCover) {
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <rect width="1280" height="720" fill="#FFFFFF"/>
  <g transform="translate(${lanternX}, 235)" fill="none" stroke="#CBD5E1" opacity="0.52">
    <circle cx="0" cy="0" r="95" stroke-width="2"/>
    <circle cx="0" cy="0" r="155" stroke-width="1.6" stroke-dasharray="6 5"/>
    <circle cx="0" cy="0" r="220" stroke-width="2"/>
    <circle cx="0" cy="0" r="285" stroke-width="1.4" stroke-dasharray="10 6"/>
    <circle cx="0" cy="0" r="345" stroke-width="1.2"/>
    <polygon points="0,-220 55,-55 220,0 55,55 0,220 -55,55 -220,0 -55,-55" stroke-width="1.5"/>
    <polygon points="0,-220 55,-55 220,0 55,55 0,220 -55,55 -220,0 -55,-55" stroke-width="1.5" transform="rotate(45)"/>
    <polygon points="0,-150 38,-38 150,0 38,38 0,150 -38,38 -150,0 -38,-38" stroke-width="1.2" transform="rotate(22.5)"/>
  </g>
  <g stroke="${ink}" stroke-width="2.2" stroke-dasharray="2 8" stroke-linecap="round">
    <line x1="${lanternX - 88}" y1="0" x2="${lanternX - 88}" y2="305"/>
    <line x1="${lanternX + 54}" y1="0" x2="${lanternX + 54}" y2="215"/>
    <line x1="${lanternX + 115}" y1="0" x2="${lanternX + 115}" y2="335"/>
  </g>
  <line x1="${lanternX}" y1="0" x2="${lanternX}" y2="375" stroke="${ink}" stroke-width="2.2"/>
  <polygon points="${lanternX - 88},294 ${lanternX - 82},308 ${lanternX - 67},309 ${lanternX - 78},319 ${lanternX - 75},334 ${lanternX - 88},326 ${lanternX - 101},334 ${lanternX - 98},319 ${lanternX - 109},309 ${lanternX - 94},308" fill="${ink}"/>
  <polygon points="${lanternX + 54},204 ${lanternX + 59},214 ${lanternX + 70},215 ${lanternX + 61},222 ${lanternX + 64},233 ${lanternX + 54},227 ${lanternX + 44},233 ${lanternX + 47},222 ${lanternX + 38},215 ${lanternX + 49},214" fill="${ink}"/>
  <polygon points="${lanternX + 115},320 ${lanternX + 123},337 ${lanternX + 141},338 ${lanternX + 127},350 ${lanternX + 131},368 ${lanternX + 115},358 ${lanternX + 99},368 ${lanternX + 103},350 ${lanternX + 89},338 ${lanternX + 107},337" fill="${ink}"/>
  <g transform="translate(${lanternX}, 380)">
    <circle cx="0" cy="0" r="10" fill="none" stroke="${ink}" stroke-width="3"/>
    <path d="M-24 44 Q0 6 24 44 Z" fill="none" stroke="${ink}" stroke-width="3.2"/>
    <rect x="-54" y="44" width="108" height="14" rx="7" fill="${ink}"/>
    <path d="M-46 58 L46 58 L46 155 Q46 188 0 212 Q-46 188 -46 155 Z" fill="#FFFFFF" stroke="${ink}" stroke-width="4"/>
    <path d="M-36 68 L36 68 L36 150 Q36 176 0 196 Q-36 176 -36 150 Z" fill="#F1F5F9" stroke="${accent}" stroke-width="1.5"/>
    <g stroke="${ink}" stroke-width="1.4" opacity="0.55" fill="none">
      <line x1="-36" y1="100" x2="36" y2="100"/>
      <line x1="-36" y1="138" x2="36" y2="138"/>
      <line x1="0" y1="68" x2="0" y2="195"/>
      <polygon points="0,78 24,104 0,130 -24,104"/>
      <polygon points="0,122 24,148 0,174 -24,148"/>
    </g>
    <circle cx="0" cy="218" r="5" fill="${ink}"/>
  </g>
</svg>`;
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <rect width="1280" height="720" fill="#FFFFFF"/>
  <g transform="translate(${isRtl ? 75 : 1205}, 95)" fill="none" stroke="#CBD5E1" opacity="0.38">
    <circle cx="0" cy="0" r="90" stroke-width="1.5"/>
    <circle cx="0" cy="0" r="140" stroke-width="1.2" stroke-dasharray="5 5"/>
    <polygon points="0,-135 32,-32 135,0 32,32 0,135 -32,32 -135,0 -32,-32" stroke-width="1.2"/>
  </g>
  <rect x="0" y="0" width="1280" height="10" fill="${ink}"/>
</svg>`;
  }

  // 4. Modern Mint Infographic
  if (id === 'modern_mint_infographic') {
    const mint = design.primaryColor || '#0F9D76';
    const mintLight = '#47D6A7';
    const amber = design.accentColor || '#F59E0B';

    if (isCover) {
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <defs>
    <linearGradient id="mintWave" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${mintLight}"/>
      <stop offset="100%" stop-color="${mint}"/>
    </linearGradient>
  </defs>
  <rect width="1280" height="720" fill="#FFFFFF"/>
  <path d="${isRtl ? 'M540 0 Q690 220 570 480 Q510 610 620 720 L1280 720 L1280 0 Z' : 'M0 0 L740 0 Q590 220 710 480 Q770 610 660 720 L0 720 Z'}" fill="url(#mintWave)" opacity="0.16"/>
  <circle cx="${isRtl ? 1130 : 150}" cy="135" r="240" fill="url(#mintWave)" opacity="0.18"/>
  <circle cx="${isRtl ? 120 : 1160}" cy="620" r="150" fill="${amber}" opacity="0.12"/>
  <rect x="${isRtl ? 1218 : 48}" y="72" width="14" height="576" rx="7" fill="${mint}"/>
  <rect x="${isRtl ? 1196 : 70}" y="128" width="6" height="160" rx="3" fill="${amber}"/>
  <path d="M0 685 L1280 658 L1280 720 L0 720 Z" fill="${mint}" opacity="0.12"/>
</svg>`;
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <rect width="1280" height="720" fill="#FFFFFF"/>
  <rect x="0" y="0" width="1280" height="12" fill="${mint}"/>
  <rect x="${isRtl ? 980 : 0}" y="0" width="300" height="12" fill="${amber}"/>
  <circle cx="${isRtl ? 60 : 1220}" cy="660" r="110" fill="${mintLight}" opacity="0.12"/>
  <circle cx="${isRtl ? 115 : 1165}" cy="690" r="52" fill="${amber}" opacity="0.12"/>
</svg>`;
  }

  // 5. Andalusian Cream & Mashrabiya
  if (id === 'andalusian_cream_arch') {
    const creamBg = design.backgroundColor || '#FAF7F0';
    const pine = design.primaryColor || '#1B3B36';
    const sandGold = design.accentColor || '#D4A359';
    const sandWave = '#C9C0B1';
    const archSideX = isRtl ? 0 : 1120;
    const lanternBaseX = isRtl ? 1095 : 185;

    if (isCover) {
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <defs>
    <pattern id="mashrabiya" width="32" height="32" patternUnits="userSpaceOnUse">
      <path d="M16 0 L32 16 L16 32 L0 16 Z" fill="none" stroke="${sandGold}" stroke-width="1" opacity="0.55"/>
      <circle cx="16" cy="16" r="5" fill="none" stroke="${sandGold}" stroke-width="0.9" opacity="0.55"/>
    </pattern>
  </defs>
  <rect width="1280" height="720" fill="${creamBg}"/>
  <g fill="#E7E0D3" opacity="0.9" transform="translate(${isRtl ? 780 : 120}, 280)">
    <rect x="35" y="120" width="22" height="190"/>
    <path d="M32 120 Q46 92 60 120 Z"/>
    <rect x="115" y="75" width="26" height="235"/>
    <path d="M111 75 Q128 40 145 75 Z"/>
    <path d="M155 310 L155 215 Q265 95 375 215 L375 310 Z"/>
    <rect x="263" y="96" width="4" height="32"/>
    <rect x="385" y="95" width="24" height="215"/>
    <path d="M382 95 Q397 65 412 95 Z"/>
  </g>
  <path d="M0 612 Q320 688 690 605 T1280 568 L1280 720 L0 720 Z" fill="${sandWave}" opacity="0.72"/>
  <g transform="translate(${archSideX}, 0)">
    <path d="${isRtl ? 'M0 148 Q75 162 112 225 Q155 268 122 332 Q162 395 148 475 L148 720 L0 720 Z' : 'M160 148 Q85 162 48 225 Q5 268 38 332 Q-2 395 12 475 L12 720 L160 720 Z'}" fill="${pine}" stroke="${sandGold}" stroke-width="8"/>
    <path d="${isRtl ? 'M0 156 Q70 168 106 228 Q146 268 114 332 Q152 395 139 472 L139 720 L0 720 Z' : 'M160 156 Q90 168 54 228 Q14 268 46 332 Q8 395 21 472 L21 720 L160 720 Z'}" fill="url(#mashrabiya)"/>
  </g>
  <g fill="#154D26" opacity="0.92" transform="${isRtl ? 'translate(85, 520)' : 'translate(1195, 520) scale(-1,1)'}">
    <path d="M0 200 Q45 90 145 -85 Q95 55 30 200 Z"/>
    <path d="M-25 200 Q10 85 52 -45 Q28 85 8 200 Z" fill="#1E6031"/>
    <path d="M-45 200 Q-65 110 -55 15 Q-20 95 -15 200 Z" fill="#103D1D"/>
    <path d="M18 200 Q95 145 188 118 Q115 178 48 200 Z" fill="#1B562B"/>
  </g>
  <g stroke="${sandGold}" stroke-width="2.2" fill="none">
    <line x1="${lanternBaseX - 52}" y1="0" x2="${lanternBaseX - 52}" y2="75"/>
    <rect x="${lanternBaseX - 66}" y="75" width="28" height="44" rx="10"/>
    <line x1="${lanternBaseX - 66}" y1="90" x2="${lanternBaseX - 38}" y2="90"/>
    <line x1="${lanternBaseX}" y1="0" x2="${lanternBaseX}" y2="155"/>
    <path d="M${lanternBaseX - 24} 178 Q${lanternBaseX} 145 ${lanternBaseX + 24} 178 L${lanternBaseX + 24} 238 Q${lanternBaseX} 264 ${lanternBaseX - 24} 238 Z"/>
    <line x1="${lanternBaseX - 24}" y1="194" x2="${lanternBaseX + 24}" y2="194"/>
    <line x1="${lanternBaseX - 24}" y1="226" x2="${lanternBaseX + 24}" y2="226"/>
    <line x1="${lanternBaseX}" y1="178" x2="${lanternBaseX}" y2="248"/>
  </g>
  <g transform="translate(640, 118)" stroke="${sandGold}" stroke-width="1.6" fill="none">
    <rect x="-22" y="-22" width="44" height="44"/>
    <rect x="-22" y="-22" width="44" height="44" transform="rotate(45)"/>
    <circle cx="0" cy="0" r="10"/>
  </g>
</svg>`;
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <defs>
    <pattern id="mashMini" width="24" height="24" patternUnits="userSpaceOnUse">
      <path d="M12 0 L24 12 L12 24 L0 12 Z" fill="none" stroke="${sandGold}" stroke-width="0.9" opacity="0.5"/>
    </pattern>
  </defs>
  <rect width="1280" height="720" fill="${creamBg}"/>
  <rect x="${isRtl ? 0 : 1252}" y="0" width="28" height="720" fill="${pine}"/>
  <rect x="${isRtl ? 0 : 1252}" y="0" width="28" height="720" fill="url(#mashMini)"/>
  <line x1="${isRtl ? 28 : 1252}" y1="0" x2="${isRtl ? 28 : 1252}" y2="720" stroke="${sandGold}" stroke-width="3"/>
  <path d="M0 682 Q380 715 760 680 T1280 676 L1280 720 L0 720 Z" fill="${sandWave}" opacity="0.28"/>
</svg>`;
  }

  // 6. Midnight Aurora Dark — Full Dark-Mode Luminous Presentation
  if (id === 'midnight_aurora') {
    const cyan = design.primaryColor || '#38BDF8';
    const gold = design.accentColor || '#F5C451';
    const obsidian = design.backgroundColor || '#0B1324';

    if (isCover) {
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <defs>
    <radialGradient id="aur1" cx="${isRtl ? '18%' : '82%'}" cy="24%" r="55%">
      <stop offset="0%" stop-color="${cyan}" stop-opacity="0.26"/>
      <stop offset="100%" stop-color="${obsidian}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="aur2" cx="${isRtl ? '84%' : '16%'}" cy="84%" r="48%">
      <stop offset="0%" stop-color="${gold}" stop-opacity="0.18"/>
      <stop offset="100%" stop-color="${obsidian}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1280" height="720" fill="${obsidian}"/>
  <rect width="1280" height="720" fill="url(#aur1)"/>
  <rect width="1280" height="720" fill="url(#aur2)"/>
  <!-- Precision Orbital Arcs -->
  <g fill="none" stroke="${cyan}" opacity="0.24">
    <circle cx="${isRtl ? 220 : 1060}" cy="360" r="190" stroke-width="1.5"/>
    <circle cx="${isRtl ? 220 : 1060}" cy="360" r="290" stroke-width="1" stroke-dasharray="6 10"/>
    <circle cx="${isRtl ? 220 : 1060}" cy="360" r="390" stroke-width="0.9"/>
  </g>
  <g fill="${gold}" opacity="0.7">
    <circle cx="190" cy="145" r="2.6"/><circle cx="310" cy="95" r="1.8"/><circle cx="965" cy="120" r="2.2"/>
    <circle cx="1120" cy="245" r="2.5"/><circle cx="880" cy="610" r="2"/><circle cx="265" cy="600" r="2.4"/>
  </g>
  <rect x="0" y="0" width="1280" height="6" fill="${cyan}"/>
  <rect x="${isRtl ? 860 : 0}" y="0" width="420" height="6" fill="${gold}"/>
</svg>`;
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <defs>
    <radialGradient id="aurSub" cx="${isRtl ? '8%' : '92%'}" cy="90%" r="45%">
      <stop offset="0%" stop-color="${cyan}" stop-opacity="0.14"/>
      <stop offset="100%" stop-color="${obsidian}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1280" height="720" fill="${obsidian}"/>
  <rect width="1280" height="720" fill="url(#aurSub)"/>
  <rect x="0" y="0" width="1280" height="8" fill="${cyan}"/>
  <rect x="${isRtl ? 960 : 0}" y="0" width="320" height="8" fill="${gold}"/>
  <g fill="none" stroke="${cyan}" opacity="0.14">
    <circle cx="${isRtl ? 80 : 1200}" cy="650" r="145" stroke-width="1.2" stroke-dasharray="4 8"/>
  </g>
</svg>`;
  }

  // 7. Terracotta & Olive Heritage
  if (id === 'terracotta_heritage') {
    const terra = design.primaryColor || '#9A3B26';
    const olive = design.accentColor || '#4A6741';
    const sand = design.backgroundColor || '#FBF6EE';

    if (isCover) {
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <defs>
    <pattern id="terraTile" width="36" height="36" patternUnits="userSpaceOnUse">
      <path d="M18 0 L36 18 L18 36 L0 18 Z" fill="none" stroke="#F4DFC8" stroke-width="1.2" opacity="0.45"/>
      <rect x="13" y="13" width="10" height="10" fill="none" stroke="#F4DFC8" stroke-width="0.9" opacity="0.45"/>
    </pattern>
  </defs>
  <rect width="1280" height="720" fill="${sand}"/>
  <!-- Vertical Terracotta Architectural Ribbon -->
  <rect x="${isRtl ? 1140 : 0}" y="0" width="140" height="720" fill="${terra}"/>
  <rect x="${isRtl ? 1140 : 0}" y="0" width="140" height="720" fill="url(#terraTile)"/>
  <rect x="${isRtl ? 1128 : 140}" y="0" width="12" height="720" fill="${olive}"/>
  <!-- Warm Clay Arched Accent -->
  <path d="${isRtl ? 'M0 545 Q175 495 340 570 T760 630 L760 720 L0 720 Z' : 'M520 630 Q840 545 1040 565 T1280 540 L1280 720 L520 720 Z'}" fill="${terra}" opacity="0.1"/>
  <circle cx="${isRtl ? 120 : 1160}" cy="115" r="85" fill="${olive}" opacity="0.1"/>
  <rect x="34" y="34" width="1212" height="652" rx="10" fill="none" stroke="${terra}" stroke-width="1.4" opacity="0.28"/>
</svg>`;
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <rect width="1280" height="720" fill="${sand}"/>
  <rect x="${isRtl ? 1252 : 0}" y="0" width="28" height="720" fill="${terra}"/>
  <rect x="${isRtl ? 1246 : 28}" y="0" width="6" height="720" fill="${olive}"/>
  <line x1="0" y1="712" x2="1280" y2="712" stroke="${terra}" stroke-width="8" opacity="0.22"/>
</svg>`;
  }

  // 8. Sapphire Geometric Bold — Magazine Diagonal Composition
  if (id === 'sapphire_geometric') {
    const cobalt = design.primaryColor || '#1D4ED8';
    const sky = design.accentColor || '#0EA5E9';
    const canvas = design.backgroundColor || '#F8FAFC';

    if (isCover) {
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <defs>
    <linearGradient id="saphGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#0F2557"/>
      <stop offset="60%" stop-color="${cobalt}"/>
      <stop offset="100%" stop-color="${sky}"/>
    </linearGradient>
  </defs>
  <rect width="1280" height="720" fill="url(#saphGrad)"/>
  <!-- Bold Diagonal Geometric Facets -->
  <polygon points="${isRtl ? '0,0 560,0 380,720 0,720' : '720,0 1280,0 1280,720 900,720'}" fill="#FFFFFF" opacity="0.09"/>
  <polygon points="${isRtl ? '0,440 480,720 0,720' : '800,720 1280,440 1280,720'}" fill="${sky}" opacity="0.24"/>
  <polygon points="${isRtl ? '1110,0 1280,0 1280,260' : '0,0 170,0 0,260'}" fill="#FFFFFF" opacity="0.14"/>
  <line x1="${isRtl ? 560 : 720}" y1="0" x2="${isRtl ? 380 : 900}" y2="720" stroke="${sky}" stroke-width="4" opacity="0.7"/>
</svg>`;
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <rect width="1280" height="720" fill="${canvas}"/>
  <polygon points="${isRtl ? '1110,0 1280,0 1280,140 1190,140' : '0,0 170,0 90,140 0,140'}" fill="${cobalt}" opacity="0.12"/>
  <rect x="0" y="0" width="1280" height="10" fill="${cobalt}"/>
  <polygon points="${isRtl ? '0,660 210,720 0,720' : '1070,720 1280,660 1280,720'}" fill="${sky}" opacity="0.16"/>
</svg>`;
  }

  // 9. Botanical Sage Mist — Organic Calming Cards
  if (id === 'botanical_sage') {
    const forest = design.primaryColor || '#1F4E3D';
    const honey = design.accentColor || '#C58B2A';
    const mist = design.backgroundColor || '#F3F8F5';

    if (isCover) {
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <rect width="1280" height="720" fill="${mist}"/>
  <circle cx="${isRtl ? 140 : 1140}" cy="120" r="240" fill="${forest}" opacity="0.08"/>
  <circle cx="${isRtl ? 1160 : 120}" cy="640" r="220" fill="${honey}" opacity="0.11"/>
  <!-- Minimal Botanical Branch Silhouettes -->
  <g fill="${forest}" opacity="0.18" transform="${isRtl ? 'translate(55, 420)' : 'translate(1225, 420) scale(-1,1)'}">
    <path d="M0 300 Q60 150 170 20 Q95 160 35 300 Z"/>
    <ellipse cx="95" cy="140" rx="42" ry="18" transform="rotate(-35 95 140)"/>
    <ellipse cx="145" cy="85" rx="34" ry="14" transform="rotate(-48 145 85)"/>
    <ellipse cx="55" cy="195" rx="46" ry="18" transform="rotate(-22 55 195)"/>
  </g>
  <rect x="36" y="36" width="1208" height="648" rx="22" fill="none" stroke="${forest}" stroke-width="2" opacity="0.22"/>
  <rect x="${isRtl ? 1222 : 44}" y="120" width="10" height="190" rx="5" fill="${honey}"/>
</svg>`;
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <rect width="1280" height="720" fill="${mist}"/>
  <rect x="0" y="0" width="1280" height="12" fill="${forest}"/>
  <circle cx="${isRtl ? 52 : 1228}" cy="665" r="120" fill="${forest}" opacity="0.06"/>
  <circle cx="${isRtl ? 120 : 1160}" cy="685" r="46" fill="${honey}" opacity="0.13"/>
</svg>`;
  }

  // 10. Crimson & Pearl Monograph
  if (id === 'crimson_editorial') {
    const crimson = design.primaryColor || '#6B1D2F';
    const gold = design.accentColor || '#C6964B';
    const pearl = design.backgroundColor || '#FCFBF9';

    if (isCover) {
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <defs>
    <linearGradient id="crimGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${crimson}"/>
      <stop offset="100%" stop-color="#3E0F1B"/>
    </linearGradient>
  </defs>
  <rect width="1280" height="720" fill="url(#crimGrad)"/>
  <rect x="38" y="38" width="1204" height="644" fill="none" stroke="${gold}" stroke-width="2.2" opacity="0.8"/>
  <rect x="52" y="52" width="1176" height="616" fill="none" stroke="${gold}" stroke-width="0.9" opacity="0.45"/>
  <!-- Top & Bottom Classical Diamond Centerpieces -->
  <g fill="${gold}" opacity="0.85">
    <polygon points="640,26 654,38 640,50 626,38"/>
    <polygon points="640,670 654,682 640,694 626,682"/>
  </g>
  <circle cx="640" cy="360" r="290" fill="none" stroke="${gold}" stroke-width="0.8" opacity="0.18"/>
</svg>`;
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <rect width="1280" height="720" fill="${pearl}"/>
  <rect x="0" y="0" width="1280" height="14" fill="${crimson}"/>
  <line x1="0" y1="20" x2="1280" y2="20" stroke="${gold}" stroke-width="2"/>
  <rect x="24" y="32" width="1232" height="664" fill="none" stroke="${crimson}" stroke-width="1" opacity="0.16"/>
</svg>`;
  }

  // 11. Vibrant Sunrise Youth
  if (id === 'vibrant_youth') {
    const indigo = design.primaryColor || '#4338CA';
    const coral = design.accentColor || '#EA580C';
    const warmWhite = design.backgroundColor || '#FFFDFB';

    if (isCover) {
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <rect width="1280" height="720" fill="${warmWhite}"/>
  <circle cx="${isRtl ? 105 : 1175}" cy="115" r="210" fill="${coral}" opacity="0.14"/>
  <circle cx="${isRtl ? 1170 : 110}" cy="625" r="245" fill="${indigo}" opacity="0.12"/>
  <path d="M0 645 Q340 595 660 648 T1280 625 L1280 720 L0 720 Z" fill="${indigo}" opacity="0.1"/>
  <!-- Playful Geometric Confetti Accents -->
  <g opacity="0.45">
    <rect x="${isRtl ? 195 : 1055}" y="520" width="26" height="26" rx="7" fill="${coral}" transform="rotate(18 ${isRtl ? 208 : 1068} 533)"/>
    <circle cx="${isRtl ? 265 : 1015}" cy="565" r="10" fill="${indigo}"/>
    <rect x="${isRtl ? 1020 : 230}" y="95" width="22" height="22" rx="6" fill="${indigo}" transform="rotate(-20 ${isRtl ? 1031 : 241} 106)"/>
  </g>
  <rect x="0" y="0" width="1280" height="16" fill="${indigo}"/>
  <rect x="${isRtl ? 860 : 0}" y="0" width="420" height="16" fill="${coral}"/>
</svg>`;
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <rect width="1280" height="720" fill="${warmWhite}"/>
  <rect x="0" y="0" width="1280" height="12" fill="${indigo}"/>
  <rect x="${isRtl ? 900 : 0}" y="0" width="380" height="12" fill="${coral}"/>
  <circle cx="${isRtl ? 64 : 1216}" cy="675" r="95" fill="${coral}" opacity="0.09"/>
</svg>`;
  }

  // 12. Architectural Blueprint Slate
  if (id === 'modern_slate') {
    const teal = design.primaryColor || '#0F4C5C';
    const copper = design.accentColor || '#E36414';
    const slateBg = design.backgroundColor || '#F5F8FA';

    if (isCover) {
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <defs>
    <pattern id="bpGrid" width="40" height="40" patternUnits="userSpaceOnUse">
      <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#FFFFFF" stroke-width="0.7" opacity="0.1"/>
    </pattern>
  </defs>
  <rect width="1280" height="720" fill="${teal}"/>
  <rect width="1280" height="720" fill="url(#bpGrid)"/>
  <rect x="${isRtl ? 1236 : 0}" y="0" width="44" height="720" fill="${copper}"/>
  <g stroke="#FFFFFF" stroke-width="1.5" opacity="0.35" fill="none">
    <path d="M56 56 L96 56 M56 56 L56 96"/>
    <path d="M1224 664 L1184 664 M1224 664 L1224 624"/>
    <circle cx="${isRtl ? 165 : 1115}" cy="560" r="110" stroke-dasharray="6 6"/>
  </g>
</svg>`;
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <defs>
    <pattern id="bpLight" width="40" height="40" patternUnits="userSpaceOnUse">
      <path d="M 40 0 L 0 0 0 40" fill="none" stroke="${teal}" stroke-width="0.6" opacity="0.06"/>
    </pattern>
  </defs>
  <rect width="1280" height="720" fill="${slateBg}"/>
  <rect width="1280" height="720" fill="url(#bpLight)"/>
  <rect x="${isRtl ? 1258 : 0}" y="0" width="22" height="720" fill="${teal}"/>
  <rect x="${isRtl ? 1252 : 22}" y="0" width="6" height="720" fill="${copper}"/>
</svg>`;
  }

  // 13. Academic Ivory Journal
  if (id === 'academic_ivory') {
    const ink = design.primaryColor || '#1E3A5F';
    const bronze = design.accentColor || '#A67C2E';
    const ivory = design.backgroundColor || '#FBF8F1';

    if (isCover) {
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <rect width="1280" height="720" fill="${ivory}"/>
  <rect x="0" y="0" width="1280" height="22" fill="${ink}"/>
  <rect x="0" y="698" width="1280" height="22" fill="${ink}"/>
  <rect x="34" y="42" width="1212" height="636" fill="none" stroke="${bronze}" stroke-width="2" opacity="0.7"/>
  <rect x="44" y="52" width="1192" height="616" fill="none" stroke="${ink}" stroke-width="0.8" opacity="0.25"/>
  <rect x="${isRtl ? 1212 : 52}" y="52" width="16" height="616" fill="${bronze}" opacity="0.18"/>
</svg>`;
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <rect width="1280" height="720" fill="${ivory}"/>
  <rect x="0" y="0" width="1280" height="10" fill="${ink}"/>
  <line x1="36" y1="18" x2="1244" y2="18" stroke="${bronze}" stroke-width="1.6"/>
  <line x1="36" y1="704" x2="1244" y2="704" stroke="${bronze}" stroke-width="1.2" opacity="0.6"/>
</svg>`;
  }

  // 14. Swiss Smartboard Minimal
  if (id === 'minimal_clean') {
    const charcoal = design.primaryColor || '#111827';
    const amber = design.accentColor || '#D97706';

    if (isCover) {
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <rect width="1280" height="720" fill="#FFFFFF"/>
  <rect x="${isRtl ? 1226 : 0}" y="0" width="54" height="720" fill="${charcoal}"/>
  <rect x="${isRtl ? 1214 : 54}" y="0" width="12" height="260" fill="${amber}"/>
  <line x1="64" y1="640" x2="1180" y2="640" stroke="#E5E7EB" stroke-width="2"/>
</svg>`;
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <rect width="1280" height="720" fill="#FFFFFF"/>
  <rect x="0" y="0" width="1280" height="8" fill="${charcoal}"/>
  <rect x="${isRtl ? 1040 : 0}" y="0" width="240" height="8" fill="${amber}"/>
</svg>`;
  }

  // 15. Najaf Turquoise & Gold Dome (Twelver Shia Islamic Heritage)
  if (id === 'najaf_turquoise_dome') {
    const turquoise = design.primaryColor || '#0B4F5C';
    const gold = design.accentColor || '#D4AF37';
    const alabaster = design.backgroundColor || '#F6FAFA';

    if (isCover) {
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <defs>
    <linearGradient id="najafBg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${turquoise}"/>
      <stop offset="60%" stop-color="#083B45"/>
      <stop offset="100%" stop-color="#05262E"/>
    </linearGradient>
    <pattern id="najafStar" width="72" height="72" patternUnits="userSpaceOnUse">
      <g fill="none" stroke="${gold}" stroke-width="0.8" opacity="0.16">
        <polygon points="36,8 44,28 64,36 44,44 36,64 28,44 8,36 28,28"/>
        <rect x="20" y="20" width="32" height="32" transform="rotate(45 36 36)"/>
      </g>
    </pattern>
  </defs>
  <rect width="1280" height="720" fill="url(#najafBg)"/>
  <rect width="1280" height="720" fill="url(#najafStar)"/>
  <!-- Symmetrical Islamic Pointed Arch & Dome Silhouette -->
  <path d="M120 690 L120 265 Q120 115 640 52 Q1160 115 1160 265 L1160 690" fill="none" stroke="${gold}" stroke-width="2.4" opacity="0.72"/>
  <path d="M148 672 L148 272 Q148 142 640 82 Q1132 142 1132 272 L1132 672" fill="none" stroke="${gold}" stroke-width="1" opacity="0.38"/>
  <!-- Corner 8-point Gold Rosettes -->
  <circle cx="84" cy="84" r="24" fill="none" stroke="${gold}" stroke-width="1.4" opacity="0.45"/>
  <circle cx="1196" cy="84" r="24" fill="none" stroke="${gold}" stroke-width="1.4" opacity="0.45"/>
  <rect x="0" y="704" width="1280" height="16" fill="${gold}" opacity="0.9"/>
</svg>`;
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <defs>
    <pattern id="najafLight" width="84" height="84" patternUnits="userSpaceOnUse">
      <polygon points="42,14 50,34 70,42 50,50 42,70 34,50 14,42 34,34" fill="none" stroke="${turquoise}" stroke-width="0.6" opacity="0.06"/>
    </pattern>
  </defs>
  <rect width="1280" height="720" fill="${alabaster}"/>
  <rect width="1280" height="720" fill="url(#najafLight)"/>
  <rect x="0" y="0" width="1280" height="12" fill="${turquoise}"/>
  <rect x="0" y="12" width="1280" height="3.5" fill="${gold}"/>
  <path d="M${isRtl ? '1220 24 L1264 24 L1264 68' : '60 24 L16 24 L16 68'}" fill="none" stroke="${gold}" stroke-width="2" opacity="0.7"/>
  <rect x="0" y="712" width="1280" height="8" fill="${turquoise}" opacity="0.85"/>
</svg>`;
  }

  // 16. Pedagogical Infographic Pro
  if (id === 'pedagogical_infographic_pro') {
    const deepBlue = design.primaryColor || '#0D3B66';
    const amber = design.accentColor || '#E07A2F';
    const canvas = design.backgroundColor || '#F8FAFC';

    if (isCover) {
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <defs>
    <pattern id="pedGrid" width="32" height="32" patternUnits="userSpaceOnUse">
      <circle cx="2" cy="2" r="1.1" fill="${deepBlue}" opacity="0.1"/>
    </pattern>
  </defs>
  <rect width="1280" height="720" fill="${canvas}"/>
  <rect width="1280" height="720" fill="url(#pedGrid)"/>
  <!-- Modular Pedagogical Ribbon & Progress Nodes -->
  <rect x="${isRtl ? 1234 : 0}" y="0" width="46" height="720" fill="${deepBlue}"/>
  <rect x="${isRtl ? 1222 : 46}" y="0" width="12" height="720" fill="${amber}"/>
  <g opacity="0.16">
    <rect x="${isRtl ? 70 : 940}" y="70" width="240" height="18" rx="9" fill="${deepBlue}"/>
    <rect x="${isRtl ? 70 : 1010}" y="102" width="170" height="14" rx="7" fill="${amber}"/>
  </g>
  <g stroke="${deepBlue}" stroke-width="2" opacity="0.22" fill="none">
    <line x1="120" y1="646" x2="1120" y2="646"/>
    <circle cx="260" cy="646" r="8" fill="${deepBlue}"/>
    <circle cx="510" cy="646" r="8" fill="${amber}"/>
    <circle cx="760" cy="646" r="8" fill="#0F766E"/>
    <circle cx="1010" cy="646" r="8" fill="${deepBlue}"/>
  </g>
</svg>`;
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <defs>
    <pattern id="pedDot" width="36" height="36" patternUnits="userSpaceOnUse">
      <circle cx="2" cy="2" r="0.9" fill="${deepBlue}" opacity="0.06"/>
    </pattern>
  </defs>
  <rect width="1280" height="720" fill="${canvas}"/>
  <rect width="1280" height="720" fill="url(#pedDot)"/>
  <rect x="0" y="0" width="1280" height="10" fill="${deepBlue}"/>
  <rect x="${isRtl ? 960 : 0}" y="0" width="320" height="10" fill="${amber}"/>
  <rect x="${isRtl ? 1272 : 0}" y="10" width="8" height="710" fill="${deepBlue}" opacity="0.14"/>
</svg>`;
  }

  return null;
}

export function getTemplateBackgroundDataUri(
  design: Pick<DesignConfig, 'templateId' | 'primaryColor' | 'accentColor' | 'backgroundColor'>,
  isCover: boolean,
  isRtl = true
): string | null {
  const svg = buildTemplateBackgroundSvg(design, isCover, isRtl);
  if (!svg) return null;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
