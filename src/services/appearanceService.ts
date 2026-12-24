import { ensureFontLoaded } from '../utils/fontLoader';

export type ThemeMode = 'light' | 'dark';

export type PlatformColorPresetId =
  | 'navy_gold'
  | 'emerald_gold'
  | 'indigo_amber'
  | 'plum_gold'
  | 'slate_teal'
  | 'burgundy_gold'
  | 'custom';

export type PlatformFontId =
  | 'ibm_plex_arabic'
  | 'kufi_arabic'
  | 'naskh_arabic'
  | 'tajawal_cairo'
  | 'almarai'
  | 'readex_pro'
  | 'amiri';

export type FontStyleCategory = 'academic' | 'kufi' | 'naskh' | 'modern';

export type FontScaleLevel = number;

export interface CustomPlatformColors {
  primary: string;
  accent: string;
  canvasLight: string;
}

export interface AppearanceSettings {
  mode: ThemeMode;
  colorPreset: PlatformColorPresetId;
  customColors?: CustomPlatformColors;
  fontId: PlatformFontId;
  fontScale: FontScaleLevel;
  readerFontScale?: FontScaleLevel;
  comfortableReading?: boolean;
}

export interface ColorPresetSpec {
  id: Exclude<PlatformColorPresetId, 'custom'>;
  nameAr: string;
  nameEn: string;
  subtitleAr: string;
  subtitleEn: string;
  primary: string;
  primaryHover: string;
  primarySoft: string;
  accent: string;
  accentStrong: string;
  accentSoftLight: string;
  accentSoftDark: string;
  canvasLight: string;
  canvasDark: string;
}

export interface FontPresetSpec {
  id: PlatformFontId;
  category: FontStyleCategory;
  categoryLabelAr: string;
  categoryLabelEn: string;
  nameAr: string;
  nameEn: string;
  tagAr: string;
  tagEn: string;
  bodyAr: string;
  headingAr: string;
  bodyEn: string;
  specimenAr: string;
  specimenEn: string;
  featured?: boolean;
}

export interface FontScaleSpec {
  value: number;
  labelAr: string;
  labelEn: string;
}

export const APPEARANCE_STORAGE_KEY = 'smart_teacher_appearance_v1';

export const FONT_SCALE_MIN = 85;
export const FONT_SCALE_MAX = 135;
export const FONT_SCALE_STEP = 5;

export const READER_FONT_SCALE_MIN = 80;
export const READER_FONT_SCALE_MAX = 150;
export const READER_FONT_SCALE_STEP = 5;

export const DEFAULT_CUSTOM_COLORS: CustomPlatformColors = {
  primary: '#0F2A4D',
  accent: '#C99A3B',
  canvasLight: '#F7F9FC',
};

export const DEFAULT_APPEARANCE: AppearanceSettings = {
  mode: 'light',
  colorPreset: 'navy_gold',
  customColors: DEFAULT_CUSTOM_COLORS,
  fontId: 'ibm_plex_arabic',
  fontScale: 100,
  readerFontScale: 100,
  comfortableReading: false,
};

export const COLOR_PRESETS: ColorPresetSpec[] = [
  {
    id: 'navy_gold',
    nameAr: 'كحلي وذهبي ملكي',
    nameEn: 'Royal Navy & Gold',
    subtitleAr: 'الهوية الرسمية الأكاديمية',
    subtitleEn: 'Official Academic Palette',
    primary: '#0B1F3A',
    primaryHover: '#132C4E',
    primarySoft: '#16345C',
    accent: '#D8BA75',
    accentStrong: '#A58032',
    accentSoftLight: '#F8F3E6',
    accentSoftDark: '#262013',
    canvasLight: '#F7F9FC',
    canvasDark: '#0B1120',
  },
  {
    id: 'emerald_gold',
    nameAr: 'زمردي إسلامي',
    nameEn: 'Islamic Emerald',
    subtitleAr: 'هادئ ودافئ للتربية الدينية',
    subtitleEn: 'Serene Heritage Green',
    primary: '#0B3B2E',
    primaryHover: '#125140',
    primarySoft: '#165F4B',
    accent: '#E2C275',
    accentStrong: '#B58E36',
    accentSoftLight: '#ECF7F3',
    accentSoftDark: '#102922',
    canvasLight: '#F4F9F7',
    canvasDark: '#081512',
  },
  {
    id: 'indigo_amber',
    nameAr: 'نيلي أكاديمي',
    nameEn: 'Academic Indigo',
    subtitleAr: 'تباين عصري للتحضير والعروض',
    subtitleEn: 'Modern Deep Indigo',
    primary: '#1E1B4B',
    primaryHover: '#2E2A6D',
    primarySoft: '#3730A3',
    accent: '#F5B942',
    accentStrong: '#C27803',
    accentSoftLight: '#EEF2FF',
    accentSoftDark: '#1D1B38',
    canvasLight: '#F6F7FD',
    canvasDark: '#0C0B1F',
  },
  {
    id: 'plum_gold',
    nameAr: 'أرجواني تراثي',
    nameEn: 'Heritage Plum',
    subtitleAr: 'طابع ثقافي وأدبي راقٍ',
    subtitleEn: 'Refined Cultural Plum',
    primary: '#3B1646',
    primaryHover: '#511F60',
    primarySoft: '#612773',
    accent: '#E3B96A',
    accentStrong: '#A67C2E',
    accentSoftLight: '#FAF2FC',
    accentSoftDark: '#28132F',
    canvasLight: '#FAF7FC',
    canvasDark: '#150B1A',
  },
  {
    id: 'slate_teal',
    nameAr: 'رمادي حجري وفيروزي',
    nameEn: 'Slate & Teal',
    subtitleAr: 'عملي ومريح لجلسات العمل الطويلة',
    subtitleEn: 'Calm Focus Slate',
    primary: '#1E293B',
    primaryHover: '#334155',
    primarySoft: '#0F766E',
    accent: '#2DD4BF',
    accentStrong: '#0D9488',
    accentSoftLight: '#F0FDFA',
    accentSoftDark: '#112A2B',
    canvasLight: '#F5F9F9',
    canvasDark: '#0A1317',
  },
  {
    id: 'burgundy_gold',
    nameAr: 'عنابي كلاسيكي',
    nameEn: 'Classic Burgundy',
    subtitleAr: 'فخم وواضح للمنصات التربوية',
    subtitleEn: 'Classic Warm Burgundy',
    primary: '#4A1220',
    primaryHover: '#661A2D',
    primarySoft: '#7C2238',
    accent: '#E5C170',
    accentStrong: '#B2872C',
    accentSoftLight: '#FDF2F4',
    accentSoftDark: '#2E1118',
    canvasLight: '#FBF7F8',
    canvasDark: '#17090D',
  },
];

export const FONT_PRESETS: FontPresetSpec[] = [
  {
    id: 'ibm_plex_arabic',
    category: 'academic',
    categoryLabelAr: 'أكاديمي',
    categoryLabelEn: 'Academic',
    nameAr: 'الخط الأكاديمي (IBM Plex)',
    nameEn: 'Academic (IBM Plex Arabic)',
    tagAr: 'رصين ومنظّم للمناهج والخطط والاختبارات',
    tagEn: 'Crisp academic typography for lesson plans & exams',
    bodyAr: "'IBM Plex Sans Arabic', 'Tajawal', system-ui, sans-serif",
    headingAr: "'IBM Plex Sans Arabic', 'Cairo', system-ui, sans-serif",
    bodyEn: "'IBM Plex Sans Arabic', 'Plus Jakarta Sans', system-ui, sans-serif",
    specimenAr: 'تنظيم الدروس والأهداف التربوية بأسلوب أكاديمي رصين وواضح',
    specimenEn: 'Structured lessons and assessments with academic precision',
    featured: true,
  },
  {
    id: 'kufi_arabic',
    category: 'kufi',
    categoryLabelAr: 'كوفي',
    categoryLabelEn: 'Kufi',
    nameAr: 'الخط الكوفي (Noto Kufi)',
    nameEn: 'Kufi (Noto Kufi Arabic)',
    tagAr: 'هندسي واضح ذو طابع عربي أصيل للعناوين والعروض',
    tagEn: 'Geometric Kufi clarity ideal for headings and slides',
    bodyAr: "'Noto Kufi Arabic', 'Cairo', system-ui, sans-serif",
    headingAr: "'Noto Kufi Arabic', 'Cairo', system-ui, sans-serif",
    bodyEn: "'Plus Jakarta Sans', 'Noto Kufi Arabic', system-ui, sans-serif",
    specimenAr: 'جمال الخط الكوفي الهندسي ووضوحه في العناوين والشرائح التفاعلية',
    specimenEn: 'Distinctive geometric Kufi styling for digital classrooms',
    featured: true,
  },
  {
    id: 'naskh_arabic',
    category: 'naskh',
    categoryLabelAr: 'نسخ',
    categoryLabelEn: 'Naskh',
    nameAr: 'خط النسخ (Noto Naskh & Amiri)',
    nameEn: 'Naskh (Noto Naskh & Amiri)',
    tagAr: 'خط نسخ تقليدي مريح لقراءة النصوص الدينية والأدبية',
    tagEn: 'Traditional Naskh script ideal for reading rich Arabic texts',
    bodyAr: "'Noto Naskh Arabic', 'Amiri', Georgia, serif",
    headingAr: "'Amiri', 'Noto Naskh Arabic', Georgia, serif",
    bodyEn: "'Plus Jakarta Sans', Georgia, serif",
    specimenAr: 'اقرأ باسم ربك الذي خلق — أصالة خط النسخ ووضوح القراءة التربوية',
    specimenEn: 'Classic Naskh readability tailored for Islamic & Arabic texts',
    featured: true,
  },
  {
    id: 'tajawal_cairo',
    category: 'modern',
    categoryLabelAr: 'عصري',
    categoryLabelEn: 'Modern',
    nameAr: 'تجوّل والقاهرة',
    nameEn: 'Tajawal & Cairo',
    tagAr: 'عصري متوازن وسلس للاستخدام اليومي',
    tagEn: 'Balanced modern sans-serif',
    bodyAr: "'Tajawal', 'Cairo', system-ui, sans-serif",
    headingAr: "'Cairo', 'Tajawal', system-ui, sans-serif",
    bodyEn: "'Plus Jakarta Sans', system-ui, sans-serif",
    specimenAr: 'المعلّم الذكي — تحضير تربوي متكامل وعصري',
    specimenEn: 'Smart Teacher AI — Balanced modern classroom UI',
  },
  {
    id: 'almarai',
    category: 'modern',
    categoryLabelAr: 'هندسي',
    categoryLabelEn: 'Geometric',
    nameAr: 'المراعي',
    nameEn: 'Almarai',
    tagAr: 'ناعم ومريح للعين في القراءة المسائية',
    tagEn: 'Soft geometric comfort',
    bodyAr: "'Almarai', 'Tajawal', system-ui, sans-serif",
    headingAr: "'Almarai', 'Cairo', system-ui, sans-serif",
    bodyEn: "'Plus Jakarta Sans', 'Almarai', system-ui, sans-serif",
    specimenAr: 'قراءة مريحة للعين في القاعات الدراسية والمساء',
    specimenEn: 'Comfortable reading for classroom and evening prep',
  },
  {
    id: 'readex_pro',
    category: 'modern',
    categoryLabelAr: 'تقني عصري',
    categoryLabelEn: 'Clean Modern',
    nameAr: 'ريدكس برو (Readex Pro)',
    nameEn: 'Readex Pro',
    tagAr: 'واضح جدًا للشاشات واللوحات الذكية والتصفح السريع',
    tagEn: 'Ultra-legible modern Arabic crafted for digital displays',
    bodyAr: "'Readex Pro', 'Tajawal', system-ui, sans-serif",
    headingAr: "'Readex Pro', 'Cairo', system-ui, sans-serif",
    bodyEn: "'Readex Pro', 'Plus Jakarta Sans', system-ui, sans-serif",
    specimenAr: 'وضوح فائق على الشاشات والسبورات الذكية في جميع الصفوف',
    specimenEn: 'Crystal-clear readability across modern screens and boards',
  },
  {
    id: 'amiri',
    category: 'naskh',
    categoryLabelAr: 'نسخ تراثي',
    categoryLabelEn: 'Classic Naskh',
    nameAr: 'أميري النسخي',
    nameEn: 'Amiri Classic',
    tagAr: 'نسخ كلاسيكي أصيل للنصوص القرآنية والتراثية',
    tagEn: 'Classic calligraphic Naskh serif',
    bodyAr: "'Amiri', 'Noto Naskh Arabic', Georgia, serif",
    headingAr: "'Amiri', 'Noto Naskh Arabic', Georgia, serif",
    bodyEn: "'Plus Jakarta Sans', Georgia, serif",
    specimenAr: 'وَقُل رَّبِّ زِدْنِي عِلْمًا — عراقة الخط النسخي التراثي',
    specimenEn: 'Classic calligraphic elegance for Islamic studies',
  },
];

export const FONT_SCALE_STEPS: FontScaleSpec[] = [
  { value: 90, labelAr: 'صغير (90%)', labelEn: 'Compact (90%)' },
  { value: 100, labelAr: 'قياسي (100%)', labelEn: 'Standard (100%)' },
  { value: 115, labelAr: 'كبير (115%)', labelEn: 'Large (115%)' },
  { value: 130, labelAr: 'كبير جدًا (130%)', labelEn: 'Extra Large (130%)' },
];

export const READER_FONT_SCALE_PRESETS: FontScaleSpec[] = [
  { value: 90, labelAr: 'مدمج (90%)', labelEn: 'Compact (90%)' },
  { value: 100, labelAr: 'قياسي (100%)', labelEn: 'Standard (100%)' },
  { value: 115, labelAr: 'مريح (115%)', labelEn: 'Comfortable (115%)' },
  { value: 130, labelAr: 'للسبورة (130%)', labelEn: 'Classroom (130%)' },
  { value: 145, labelAr: 'كبير جدًا (145%)', labelEn: 'Extra Large (145%)' },
];

function isValidHexColor(hex: unknown): hex is string {
  return typeof hex === 'string' && /^#[0-9a-fA-F]{6}$/.test(hex.trim());
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((c) => c.toString(16).padStart(2, '0'))
      .join('')
  );
}

function mixHex(hexA: string, hexB: string, ratioB: number): string {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const t = Math.max(0, Math.min(1, ratioB));
  return rgbToHex(a.r * (1 - t) + b.r * t, a.g * (1 - t) + b.g * t, a.b * (1 - t) + b.b * t);
}

export function clampFontScale(value: number): number {
  if (!Number.isFinite(value)) return 100;
  const snapped = Math.round(value / FONT_SCALE_STEP) * FONT_SCALE_STEP;
  return Math.max(FONT_SCALE_MIN, Math.min(FONT_SCALE_MAX, snapped));
}

export function clampReaderFontScale(value: number): number {
  if (!Number.isFinite(value)) return 100;
  const snapped = Math.round(value / READER_FONT_SCALE_STEP) * READER_FONT_SCALE_STEP;
  return Math.max(READER_FONT_SCALE_MIN, Math.min(READER_FONT_SCALE_MAX, snapped));
}

export function normalizeAppearanceSettings(
  parsed: Partial<AppearanceSettings> | null | undefined
): AppearanceSettings {
  if (!parsed || typeof parsed !== 'object') return DEFAULT_APPEARANCE;
  const mode: ThemeMode = parsed.mode === 'dark' ? 'dark' : 'light';
  const isCustom = parsed.colorPreset === 'custom';
  const colorPreset: PlatformColorPresetId =
    isCustom || COLOR_PRESETS.some((c) => c.id === parsed.colorPreset)
      ? (parsed.colorPreset as PlatformColorPresetId)
      : DEFAULT_APPEARANCE.colorPreset;
  const fontId: PlatformFontId = FONT_PRESETS.some((f) => f.id === parsed.fontId)
    ? (parsed.fontId as PlatformFontId)
    : DEFAULT_APPEARANCE.fontId;
  const fontScale =
    typeof parsed.fontScale === 'number'
      ? clampFontScale(parsed.fontScale)
      : DEFAULT_APPEARANCE.fontScale;
  const readerFontScale =
    typeof parsed.readerFontScale === 'number'
      ? clampReaderFontScale(parsed.readerFontScale)
      : DEFAULT_APPEARANCE.readerFontScale ?? 100;

  const customColors: CustomPlatformColors = {
    primary: isValidHexColor(parsed.customColors?.primary)
      ? parsed.customColors!.primary
      : DEFAULT_CUSTOM_COLORS.primary,
    accent: isValidHexColor(parsed.customColors?.accent)
      ? parsed.customColors!.accent
      : DEFAULT_CUSTOM_COLORS.accent,
    canvasLight: isValidHexColor(parsed.customColors?.canvasLight)
      ? parsed.customColors!.canvasLight
      : DEFAULT_CUSTOM_COLORS.canvasLight,
  };

  const comfortableReading = Boolean(parsed.comfortableReading);

  return {
    mode,
    colorPreset,
    customColors,
    fontId,
    fontScale,
    readerFontScale,
    comfortableReading,
  };
}

export function loadAppearanceSettings(): AppearanceSettings {
  try {
    const raw = localStorage.getItem(APPEARANCE_STORAGE_KEY);
    if (!raw) return DEFAULT_APPEARANCE;
    const parsed = JSON.parse(raw) as Partial<AppearanceSettings>;
    return normalizeAppearanceSettings(parsed);
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

export function saveAppearanceSettings(settings: AppearanceSettings): void {
  try {
    localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Storage quota or restricted browsing mode
  }
}

export function resolveActivePalette(settings: AppearanceSettings): {
  primary: string;
  primaryHover: string;
  primarySoft: string;
  accent: string;
  accentStrong: string;
  accentSoftLight: string;
  accentSoftDark: string;
  canvasLight: string;
  canvasDark: string;
} {
  if (settings.colorPreset === 'custom') {
    const custom = settings.customColors || DEFAULT_CUSTOM_COLORS;
    const primary = isValidHexColor(custom.primary) ? custom.primary : DEFAULT_CUSTOM_COLORS.primary;
    const accent = isValidHexColor(custom.accent) ? custom.accent : DEFAULT_CUSTOM_COLORS.accent;
    const canvasLight = isValidHexColor(custom.canvasLight)
      ? custom.canvasLight
      : DEFAULT_CUSTOM_COLORS.canvasLight;
    return {
      primary,
      primaryHover: mixHex(primary, '#FFFFFF', 0.14),
      primarySoft: mixHex(primary, '#FFFFFF', 0.22),
      accent,
      accentStrong: mixHex(accent, '#000000', 0.22),
      accentSoftLight: mixHex(accent, '#FFFFFF', 0.86),
      accentSoftDark: mixHex(accent, '#0B1120', 0.82),
      canvasLight,
      canvasDark: mixHex(primary, '#070B14', 0.86),
    };
  }
  return COLOR_PRESETS.find((c) => c.id === settings.colorPreset) || COLOR_PRESETS[0];
}

export function applyAppearanceToDocument(settings: AppearanceSettings): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const palette = resolveActivePalette(settings);
  const font = FONT_PRESETS.find((f) => f.id === settings.fontId) || FONT_PRESETS[0];
  const clampedScale = clampFontScale(settings.fontScale);
  const clampedReaderScale = clampReaderFontScale(settings.readerFontScale ?? 100);
  const rootPx = Number((16 * (clampedScale / 100)).toFixed(2));

  root.classList.toggle('dark', settings.mode === 'dark');
  root.classList.toggle('comfortable-reading', Boolean(settings.comfortableReading));
  root.dataset.comfortableReading = settings.comfortableReading ? 'true' : 'false';
  root.dataset.readerScaled = clampedReaderScale !== 100 ? 'true' : 'false';
  root.style.colorScheme = settings.mode;
  root.style.fontSize = `${rootPx}px`;
  root.style.setProperty('--edu-font-scale', `${clampedScale / 100}`);
  root.style.setProperty(
    '--lesson-reader-scale',
    `${Number((clampedReaderScale / 100).toFixed(3))}`
  );

  root.style.setProperty('--brand-primary', palette.primary);
  root.style.setProperty('--brand-primary-hover', palette.primaryHover);
  root.style.setProperty('--brand-primary-soft', palette.primarySoft);
  root.style.setProperty('--brand-accent', palette.accent);
  root.style.setProperty('--brand-accent-strong', palette.accentStrong);
  root.style.setProperty(
    '--brand-accent-soft',
    settings.mode === 'dark' ? palette.accentSoftDark : palette.accentSoftLight
  );
  root.style.setProperty(
    '--canvas',
    settings.mode === 'dark' ? palette.canvasDark : palette.canvasLight
  );

  ensureFontLoaded(font.bodyAr);
  ensureFontLoaded(font.headingAr);
  root.style.setProperty('--app-font-body-ar', font.bodyAr);
  root.style.setProperty('--app-font-heading-ar', font.headingAr);
  root.style.setProperty('--app-font-body-en', font.bodyEn);

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', settings.mode === 'dark' ? palette.canvasDark : palette.primary);
  }
}
