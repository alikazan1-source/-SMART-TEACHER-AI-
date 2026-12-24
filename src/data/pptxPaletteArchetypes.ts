import type { DesignConfig, LessonProject } from '../types/lesson';

export type PptxPaletteArchetypeId =
  | 'keep_current'
  | 'royal_academic'
  | 'emerald_heritage'
  | 'warm_editorial'
  | 'executive_slate_teal'
  | 'deep_indigo_amber'
  | 'midnight_spotlight'
  | 'plum_scholar'
  | 'custom';

export interface PptxPaletteColors {
  primaryColor: string;
  accentColor: string;
  backgroundColor: string;
  textColor: string;
}

export interface PptxPaletteArchetype {
  id: Exclude<PptxPaletteArchetypeId, 'keep_current' | 'custom'>;
  nameAr: string;
  nameEn: string;
  toneAr: string;
  toneEn: string;
  colors: PptxPaletteColors;
}

export const PPTX_PALETTE_ARCHETYPES: PptxPaletteArchetype[] = [
  {
    id: 'royal_academic',
    nameAr: 'كحلي وذهبي أكاديمي',
    nameEn: 'Royal Academic',
    toneAr: 'رسمي ومؤسسي واضح',
    toneEn: 'Formal institutional clarity',
    colors: {
      primaryColor: '#0B1F3A',
      accentColor: '#C6A253',
      backgroundColor: '#F8FAFC',
      textColor: '#13243A',
    },
  },
  {
    id: 'emerald_heritage',
    nameAr: 'زمردي ونحاسي تراثي',
    nameEn: 'Emerald Heritage',
    toneAr: 'هادئ للتربية الدينية والأصيلة',
    toneEn: 'Serene cultural & religious tone',
    colors: {
      primaryColor: '#0B3B2E',
      accentColor: '#D4AF37',
      backgroundColor: '#F4FAF7',
      textColor: '#102A22',
    },
  },
  {
    id: 'warm_editorial',
    nameAr: 'تيراكوتا وعاجي دافئ',
    nameEn: 'Warm Editorial',
    toneAr: 'دافئ للسرد والعلوم الإنسانية',
    toneEn: 'Warm humanities & storytelling',
    colors: {
      primaryColor: '#7C2D12',
      accentColor: '#D97706',
      backgroundColor: '#FFFBF5',
      textColor: '#29150A',
    },
  },
  {
    id: 'executive_slate_teal',
    nameAr: 'حجري وفيروزي تنفيذي',
    nameEn: 'Executive Slate & Teal',
    toneAr: 'عصري للعلوم والبيانات',
    toneEn: 'Crisp STEM & analytical decks',
    colors: {
      primaryColor: '#1E293B',
      accentColor: '#0D9488',
      backgroundColor: '#F8FAFC',
      textColor: '#0F172A',
    },
  },
  {
    id: 'deep_indigo_amber',
    nameAr: 'نيلي عميق وكهرماني',
    nameEn: 'Deep Indigo & Amber',
    toneAr: 'حيوي ومتباين للشرح التفاعلي',
    toneEn: 'Vibrant high-contrast teaching',
    colors: {
      primaryColor: '#1E1B4B',
      accentColor: '#F59E0B',
      backgroundColor: '#F7F8FE',
      textColor: '#1E1B4B',
    },
  },
  {
    id: 'midnight_spotlight',
    nameAr: 'مسرح ليلي داكن',
    nameEn: 'Midnight Spotlight',
    toneAr: 'مثالي لأجهزة العرض والقاعات المعتمة',
    toneEn: 'Cinema-grade dark projector deck',
    colors: {
      primaryColor: '#0F172A',
      accentColor: '#38BDF8',
      backgroundColor: '#111827',
      textColor: '#F8FAFC',
    },
  },
  {
    id: 'plum_scholar',
    nameAr: 'أرجواني وذهبي وردي',
    nameEn: 'Scholarly Plum',
    toneAr: 'راقٍ للأدب واللغة والفكر',
    toneEn: 'Refined literary & classical feel',
    colors: {
      primaryColor: '#4A1942',
      accentColor: '#E0A96D',
      backgroundColor: '#FBF7FC',
      textColor: '#271024',
    },
  },
];

export function extractCurrentDeckColors(design?: Partial<DesignConfig>): PptxPaletteColors {
  return {
    primaryColor: design?.primaryColor || '#0B1F3A',
    accentColor: design?.accentColor || '#C6A253',
    backgroundColor: design?.backgroundColor || '#F8FAFC',
    textColor: design?.textColor || '#13243A',
  };
}

export function resolvePptxExportPalette(
  archetypeId: PptxPaletteArchetypeId,
  currentDesign: Partial<DesignConfig> | undefined,
  customColors: PptxPaletteColors
): PptxPaletteColors {
  if (archetypeId === 'keep_current') {
    return extractCurrentDeckColors(currentDesign);
  }
  if (archetypeId === 'custom') {
    return { ...customColors };
  }
  const found = PPTX_PALETTE_ARCHETYPES.find((a) => a.id === archetypeId);
  return found ? { ...found.colors } : extractCurrentDeckColors(currentDesign);
}

export function applyPaletteToProjectForPptx(
  project: LessonProject,
  palette: PptxPaletteColors,
  overrides?: {
    schoolLogoDataUrl?: string;
    schoolNameOverride?: string;
    teacherNameOverride?: string;
  }
): LessonProject {
  return {
    ...project,
    designConfig: {
      ...project.designConfig,
      primaryColor: palette.primaryColor,
      accentColor: palette.accentColor,
      backgroundColor: palette.backgroundColor,
      textColor: palette.textColor,
      ...(overrides?.schoolLogoDataUrl
        ? { schoolLogoDataUrl: overrides.schoolLogoDataUrl }
        : {}),
      ...(overrides?.schoolNameOverride
        ? { schoolNameOverride: overrides.schoolNameOverride }
        : {}),
      ...(overrides?.teacherNameOverride
        ? { teacherNameOverride: overrides.teacherNameOverride }
        : {}),
    },
  };
}
