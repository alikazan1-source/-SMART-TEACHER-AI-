import type { DesignConfig, PresentationSlide } from '../types/lesson';

export type VisualAssetCategory = 'islamic_values' | 'active_inquiry' | 'science_nature' | 'structure_thinking';

export interface SlideIconAsset {
  id: string;
  nameAr: string;
  nameEn: string;
  category: VisualAssetCategory;
  keywords: string[];
  renderInner: (p: ThemeSvgPalette) => string;
}

export interface SlideIllustrationAsset {
  id: string;
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  descriptionEn: string;
  category: VisualAssetCategory;
  keywords: string[];
  renderArtwork: (p: ThemeSvgPalette) => string;
}

export interface ThemeSvgPalette {
  primary: string;
  primaryDark: string;
  accent: string;
  accentSoft: string;
  emerald: string;
  surface: string;
  bgTop: string;
  bgBottom: string;
}

export const VISUAL_CATEGORY_LABELS: Record<VisualAssetCategory, { ar: string; en: string }> = {
  islamic_values: { ar: 'التربية الدينية والقيم', en: 'Islamic & Values' },
  active_inquiry: { ar: 'الاستقصاء والتعلم النشط', en: 'Active Inquiry' },
  science_nature: { ar: 'العلوم والبيئة', en: 'Science & Nature' },
  structure_thinking: { ar: 'التنظيم والخرائط', en: 'Structure & Maps' },
};

function safeHex(color: string | undefined, fallback: string): string {
  const cleaned = (color || '').trim();
  return /^#[0-9A-Fa-f]{6}$/.test(cleaned) ? cleaned : fallback;
}

export function resolveThemeSvgPalette(
  design?: Partial<DesignConfig>,
  isAnswerSlide = false
): ThemeSvgPalette {
  const primary = isAnswerSlide ? '#0F766E' : safeHex(design?.primaryColor, '#0B1F3A');
  const accent = safeHex(design?.accentColor, '#C6A253');
  const surface = safeHex(design?.backgroundColor, '#FFFFFF');
  const isWarmCream = surface.toUpperCase() === '#FBF7EE' || surface.toUpperCase() === '#FAF8F3';

  return {
    primary,
    primaryDark: isAnswerSlide ? '#064E3B' : '#08172B',
    accent,
    accentSoft: isAnswerSlide ? '#A7F3D0' : '#F3E5C2',
    emerald: '#0F766E',
    surface,
    bgTop: isAnswerSlide ? '#ECFDF5' : isWarmCream ? '#FDFBF5' : '#F8FAFD',
    bgBottom: isAnswerSlide ? '#D1FAE5' : isWarmCream ? '#F2EBDC' : '#ECF1F8',
  };
}

/**
 * 20 Professional, theme-adaptive SVG Icons (120x120 viewBox, crisp vector badges)
 * designed for live slide previews AND high-DPI PNG rasterization in PowerPoint.
 */
export const SLIDE_ICON_LIBRARY: SlideIconAsset[] = [
  {
    id: 'icon_open_mushaf',
    nameAr: 'كتاب ومصحف مضيء',
    nameEn: 'Illuminated Open Book',
    category: 'islamic_values',
    keywords: ['قرآن', 'آية', 'سورة', 'كتاب', 'قراءة', 'تلاوة', 'علم', 'quran', 'book'],
    renderInner: (p) => `
      <path d="M22 76 L58 84 L60 78 L62 84 L98 76 L92 38 Q76 34 60 44 Q44 34 28 38 Z" fill="${p.primary}"/>
      <path d="M28 70 L57 77 L57 44 Q42 36 31 41 Z" fill="#FFFFFF" stroke="${p.accent}" stroke-width="2"/>
      <path d="M92 70 L63 77 L63 44 Q78 36 89 41 Z" fill="#FFFDF8" stroke="${p.accent}" stroke-width="2"/>
      <line x1="36" y1="52" x2="51" y2="55" stroke="${p.primary}" stroke-width="2.5" stroke-linecap="round" opacity="0.5"/>
      <line x1="36" y1="61" x2="51" y2="64" stroke="${p.accent}" stroke-width="2.5" stroke-linecap="round"/>
      <line x1="69" y1="55" x2="84" y2="52" stroke="${p.primary}" stroke-width="2.5" stroke-linecap="round" opacity="0.5"/>
      <line x1="69" y1="64" x2="84" y2="61" stroke="${p.accent}" stroke-width="2.5" stroke-linecap="round"/>
      <circle cx="60" cy="26" r="5" fill="${p.accent}"/>
      <line x1="60" y1="15" x2="60" y2="20" stroke="${p.accent}" stroke-width="2.5" stroke-linecap="round"/>
      <line x1="49" y1="22" x2="53" y2="25" stroke="${p.accent}" stroke-width="2.5" stroke-linecap="round"/>
      <line x1="71" y1="22" x2="67" y2="25" stroke="${p.accent}" stroke-width="2.5" stroke-linecap="round"/>
    `,
  },
  {
    id: 'icon_mosque_dome',
    nameAr: 'قبة ومنارة إسلامية',
    nameEn: 'Mosque Dome & Minaret',
    category: 'islamic_values',
    keywords: ['مسجد', 'صلاة', 'عبادة', 'إسلام', 'ديني', 'تراث', 'mosque', 'islamic'],
    renderInner: (p) => `
      <path d="M36 62 Q36 34 60 24 Q84 34 84 62 Z" fill="${p.primary}"/>
      <rect x="30" y="62" width="60" height="28" rx="3" fill="${p.primary}" opacity="0.9"/>
      <path d="M51 90 L51 74 Q60 66 69 74 L69 90 Z" fill="${p.accent}"/>
      <rect x="20" y="42" width="8" height="48" rx="3" fill="${p.primary}" opacity="0.8"/>
      <polygon points="24,32 19,43 29,43" fill="${p.accent}"/>
      <rect x="92" y="42" width="8" height="48" rx="3" fill="${p.primary}" opacity="0.8"/>
      <polygon points="96,32 91,43 101,43" fill="${p.accent}"/>
      <path d="M60 14 A6 6 0 1 0 65 22 A4.5 4.5 0 1 1 60 14 Z" fill="${p.accent}"/>
    `,
  },
  {
    id: 'icon_lantern_light',
    nameAr: 'فانوس الهداية',
    nameEn: 'Guidance Lantern',
    category: 'islamic_values',
    keywords: ['هداية', 'نور', 'رمضان', 'قيمة', 'تأمل', 'lantern', 'light'],
    renderInner: (p) => `
      <line x1="60" y1="12" x2="60" y2="26" stroke="${p.accent}" stroke-width="3" stroke-linecap="round"/>
      <circle cx="60" cy="27" r="4" fill="none" stroke="${p.accent}" stroke-width="2.5"/>
      <path d="M44 38 Q60 28 76 38 Z" fill="${p.primary}"/>
      <path d="M42 40 L78 40 L72 78 L48 78 Z" fill="${p.accentSoft}" stroke="${p.primary}" stroke-width="3"/>
      <path d="M60 46 Q67 56 60 68 Q53 56 60 46 Z" fill="${p.accent}"/>
      <rect x="44" y="78" width="32" height="8" rx="3" fill="${p.primary}"/>
      <path d="M52 86 L68 86 L64 94 L56 94 Z" fill="${p.accent}"/>
    `,
  },
  {
    id: 'icon_crescent_star',
    nameAr: 'النجمة الثمانية التراثية',
    nameEn: 'Eight-Point Geometric Star',
    category: 'islamic_values',
    keywords: ['زخرفة', 'هندسة', 'توحيد', 'عقيدة', 'نجمة', 'star', 'geometric'],
    renderInner: (p) => `
      <g transform="translate(60,60)">
        <rect x="-26" y="-26" width="52" height="52" rx="5" fill="${p.primary}"/>
        <rect x="-26" y="-26" width="52" height="52" rx="5" fill="${p.accent}" opacity="0.92" transform="rotate(45)"/>
        <circle cx="0" cy="0" r="18" fill="${p.primary}"/>
        <circle cx="0" cy="0" r="10" fill="#FFFFFF"/>
        <circle cx="0" cy="0" r="4.5" fill="${p.accent}"/>
      </g>
    `,
  },
  {
    id: 'icon_justice_scales',
    nameAr: 'ميزان العدل والأمانة',
    nameEn: 'Scales of Justice',
    category: 'islamic_values',
    keywords: ['عدل', 'أمانة', 'حقوق', 'إنصاف', 'ميزان', 'حكم', 'justice', 'scales'],
    renderInner: (p) => `
      <rect x="40" y="88" width="40" height="8" rx="4" fill="${p.primary}"/>
      <rect x="57" y="28" width="6" height="62" rx="3" fill="${p.primary}"/>
      <circle cx="60" cy="26" r="6" fill="${p.accent}"/>
      <rect x="24" y="34" width="72" height="5" rx="2.5" fill="${p.accent}"/>
      <line x1="32" y1="39" x2="22" y2="62" stroke="${p.primary}" stroke-width="2.2"/>
      <line x1="32" y1="39" x2="42" y2="62" stroke="${p.primary}" stroke-width="2.2"/>
      <path d="M19 62 Q32 76 45 62 Z" fill="${p.primary}"/>
      <line x1="88" y1="39" x2="78" y2="62" stroke="${p.primary}" stroke-width="2.2"/>
      <line x1="88" y1="39" x2="98" y2="62" stroke="${p.primary}" stroke-width="2.2"/>
      <path d="M75 62 Q88 76 101 62 Z" fill="${p.primary}"/>
    `,
  },
  {
    id: 'icon_helping_hands',
    nameAr: 'البر والتكافل',
    nameEn: 'Kindness & Care',
    category: 'islamic_values',
    keywords: ['بر الوالدين', 'إحسان', 'رحمة', 'تعاون', 'صدقة', 'زكاة', 'أخلاق', 'kindness'],
    renderInner: (p) => `
      <path d="M60 44 C52 30 34 32 34 46 C34 58 48 67 60 76 C72 67 86 58 86 46 C86 32 68 30 60 44 Z" fill="${p.accent}"/>
      <path d="M22 76 Q36 68 50 76 L58 82 Q60 84 62 82 L70 76 Q84 68 98 76 L92 90 Q74 96 60 92 Q46 96 28 90 Z" fill="${p.primary}"/>
      <circle cx="60" cy="24" r="5" fill="${p.primary}" opacity="0.75"/>
    `,
  },
  {
    id: 'icon_compass_inquiry',
    nameAr: 'بوصلة الاستقصاء',
    nameEn: 'Inquiry Compass',
    category: 'active_inquiry',
    keywords: ['استقصاء', 'بحث', 'اكتشاف', 'توجيه', 'تهيئة', 'inquiry', 'compass'],
    renderInner: (p) => `
      <circle cx="60" cy="60" r="36" fill="${p.primary}"/>
      <circle cx="60" cy="60" r="29" fill="#FFFFFF"/>
      <circle cx="60" cy="60" r="24" fill="none" stroke="${p.accent}" stroke-width="2" stroke-dasharray="4 4"/>
      <polygon points="75,45 64,64 45,75 56,56" fill="${p.accent}"/>
      <polygon points="75,45 64,64 56,56" fill="${p.primary}"/>
      <circle cx="60" cy="60" r="4.5" fill="#FFFFFF" stroke="${p.primary}" stroke-width="2"/>
    `,
  },
  {
    id: 'icon_lightbulb_idea',
    nameAr: 'شرارة التفكير والإبداع',
    nameEn: 'Critical Thinking Spark',
    category: 'active_inquiry',
    keywords: ['تفكير', 'سؤال', 'فكرة', 'فرضية', 'عصف ذهني', 'تهيئة', 'idea', 'thinking'],
    renderInner: (p) => `
      <path d="M40 50 A20 20 0 1 1 80 50 C80 61 71 66 70 76 L50 76 C49 66 40 61 40 50 Z" fill="${p.accent}"/>
      <rect x="49" y="80" width="22" height="6" rx="3" fill="${p.primary}"/>
      <rect x="53" y="89" width="14" height="6" rx="3" fill="${p.primary}" opacity="0.75"/>
      <g stroke="${p.primary}" stroke-width="3" stroke-linecap="round">
        <line x1="60" y1="16" x2="60" y2="23"/>
        <line x1="31" y1="28" x2="36" y2="33"/>
        <line x1="89" y1="28" x2="84" y2="33"/>
        <line x1="22" y1="52" x2="29" y2="52"/>
        <line x1="91" y1="52" x2="98" y2="52"/>
      </g>
    `,
  },
  {
    id: 'icon_target_objectives',
    nameAr: 'هدف مخرجات التعلم',
    nameEn: 'Learning Objectives Target',
    category: 'active_inquiry',
    keywords: ['هدف', 'أهداف', 'مخرجات', 'بلوم', 'تحقيق', 'objectives', 'target'],
    renderInner: (p) => `
      <circle cx="56" cy="64" r="32" fill="${p.primary}"/>
      <circle cx="56" cy="64" r="22" fill="#FFFFFF"/>
      <circle cx="56" cy="64" r="12" fill="${p.accent}"/>
      <circle cx="56" cy="64" r="4.5" fill="${p.primary}"/>
      <line x1="58" y1="62" x2="92" y2="28" stroke="${p.primary}" stroke-width="4" stroke-linecap="round"/>
      <polygon points="94,26 80,28 86,34 88,42" fill="${p.accent}"/>
    `,
  },
  {
    id: 'icon_dialogue_chat',
    nameAr: 'حوار ومناقشة صفية',
    nameEn: 'Classroom Dialogue',
    category: 'active_inquiry',
    keywords: ['حوار', 'مناقشة', 'نشاط', 'تعاوني', 'مجموعات', 'dialogue', 'discussion'],
    renderInner: (p) => `
      <rect x="20" y="26" width="52" height="34" rx="10" fill="${p.primary}"/>
      <polygon points="32,60 44,60 30,72" fill="${p.primary}"/>
      <rect x="48" y="52" width="52" height="34" rx="10" fill="${p.accent}"/>
      <polygon points="88,86 76,86 90,96" fill="${p.accent}"/>
      <line x1="31" y1="40" x2="61" y2="40" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round"/>
      <line x1="31" y1="49" x2="51" y2="49" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round" opacity="0.7"/>
      <line x1="59" y1="66" x2="89" y2="66" stroke="${p.primary}" stroke-width="3" stroke-linecap="round"/>
      <line x1="59" y1="75" x2="79" y2="75" stroke="${p.primary}" stroke-width="3" stroke-linecap="round" opacity="0.7"/>
    `,
  },
  {
    id: 'icon_verified_shield',
    nameAr: 'درع الإجابة النموذجية',
    nameEn: 'Verified Model Answer',
    category: 'active_inquiry',
    keywords: ['إجابة', 'نموذجية', 'تغذية راجعة', 'صحيح', 'دليل', 'تعليل', 'answer', 'verified'],
    renderInner: (p) => `
      <path d="M60 18 L92 31 L92 60 C92 81 77 95 60 102 C43 95 28 81 28 60 L28 31 Z" fill="${p.emerald}"/>
      <path d="M60 25 L85 35 L85 59 C85 76 73 88 60 94 C47 88 35 76 35 59 L35 35 Z" fill="none" stroke="${p.accent}" stroke-width="2.5"/>
      <path d="M44 60 L55 71 L77 48" fill="none" stroke="#FFFFFF" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round"/>
    `,
  },
  {
    id: 'icon_trophy_growth',
    nameAr: 'وسام التعزيز والتميز',
    nameEn: 'Achievement Ribbon',
    category: 'active_inquiry',
    keywords: ['تعزيز', 'ختامي', 'تميز', 'إنجاز', 'تقويم', 'award', 'growth'],
    renderInner: (p) => `
      <polygon points="44,72 58,76 50,102 42,93 34,99" fill="${p.primary}"/>
      <polygon points="76,72 62,76 70,102 78,93 86,99" fill="${p.primary}"/>
      <circle cx="60" cy="50" r="28" fill="${p.accent}"/>
      <circle cx="60" cy="50" r="21" fill="${p.primary}"/>
      <polygon points="60,34 64,45 76,46 67,53 70,64 60,58 50,64 53,53 44,46 56,45" fill="${p.accent}"/>
    `,
  },
  {
    id: 'icon_botanical_leaf',
    nameAr: 'النبات والبيئة',
    nameEn: 'Botanical Leaf',
    category: 'science_nature',
    keywords: ['نبات', 'ورقة', 'بيئة', 'بناء ضوئي', 'طبيعة', 'أحياء', 'leaf', 'biology'],
    renderInner: (p) => `
      <path d="M26 88 Q30 34 88 26 Q92 80 42 88 Z" fill="${p.emerald}"/>
      <path d="M24 92 Q52 64 84 30" fill="none" stroke="${p.accentSoft}" stroke-width="3.5" stroke-linecap="round"/>
      <path d="M44 72 Q48 56 60 48" fill="none" stroke="${p.accentSoft}" stroke-width="2.5" stroke-linecap="round"/>
      <path d="M56 60 Q70 60 78 52" fill="none" stroke="${p.accentSoft}" stroke-width="2.5" stroke-linecap="round"/>
      <circle cx="34" cy="34" r="7" fill="${p.accent}"/>
    `,
  },
  {
    id: 'icon_atom_science',
    nameAr: 'الذرة والعلوم',
    nameEn: 'Atomic Science',
    category: 'science_nature',
    keywords: ['ذرة', 'فيزياء', 'علوم', 'طاقة', 'مادة', 'atom', 'physics'],
    renderInner: (p) => `
      <g transform="translate(60,60)">
        <ellipse cx="0" cy="0" rx="38" ry="15" fill="none" stroke="${p.primary}" stroke-width="3"/>
        <ellipse cx="0" cy="0" rx="38" ry="15" fill="none" stroke="${p.accent}" stroke-width="3" transform="rotate(60)"/>
        <ellipse cx="0" cy="0" rx="38" ry="15" fill="none" stroke="${p.emerald}" stroke-width="3" transform="rotate(-60)"/>
        <circle cx="0" cy="0" r="9" fill="${p.primary}"/>
        <circle cx="38" cy="0" r="4.5" fill="${p.accent}"/>
      </g>
    `,
  },
  {
    id: 'icon_lab_flask',
    nameAr: 'تجربة ومختبر',
    nameEn: 'Laboratory Experiment',
    category: 'science_nature',
    keywords: ['مختبر', 'تجربة', 'كيمياء', 'تفاعل', 'استنتاج', 'lab', 'chemistry'],
    renderInner: (p) => `
      <rect x="46" y="20" width="28" height="6" rx="3" fill="${p.primary}"/>
      <path d="M51 26 L51 48 L28 84 Q24 92 33 92 L87 92 Q96 92 92 84 L69 48 L69 26 Z" fill="#FFFFFF" stroke="${p.primary}" stroke-width="3.5"/>
      <path d="M39 70 L81 70 L89 84 Q91 88 85 88 L35 88 Q29 88 31 84 Z" fill="${p.emerald}" opacity="0.88"/>
      <circle cx="54" cy="79" r="3.5" fill="#FFFFFF"/>
      <circle cx="67" cy="76" r="2.5" fill="${p.accentSoft}"/>
      <circle cx="62" cy="42" r="4" fill="${p.accent}"/>
    `,
  },
  {
    id: 'icon_earth_globe',
    nameAr: 'العالم والجغرافيا',
    nameEn: 'Globe & Civilization',
    category: 'science_nature',
    keywords: ['أرض', 'عالم', 'جغرافيا', 'تاريخ', 'مجتمع', 'وطن', 'globe', 'earth'],
    renderInner: (p) => `
      <circle cx="60" cy="60" r="35" fill="${p.primary}"/>
      <ellipse cx="60" cy="60" rx="17" ry="35" fill="none" stroke="${p.accent}" stroke-width="2.2"/>
      <ellipse cx="60" cy="60" rx="35" ry="14" fill="none" stroke="${p.accent}" stroke-width="2.2"/>
      <path d="M44 42 Q55 36 66 44 Q68 55 56 58 Q46 56 44 42 Z" fill="${p.emerald}"/>
      <path d="M64 64 Q76 62 82 72 Q76 82 65 78 Z" fill="${p.accent}"/>
    `,
  },
  {
    id: 'icon_mindmap_nodes',
    nameAr: 'خريطة مفاهيم وخلاصة',
    nameEn: 'Concept Mind Map',
    category: 'structure_thinking',
    keywords: ['خلاصة', 'خريطة', 'مفاهيم', 'تلخيص', 'ربط', 'mindmap', 'summary'],
    renderInner: (p) => `
      <g stroke="${p.accent}" stroke-width="3" stroke-linecap="round">
        <line x1="60" y1="60" x2="30" y2="34"/>
        <line x1="60" y1="60" x2="90" y2="34"/>
        <line x1="60" y1="60" x2="30" y2="86"/>
        <line x1="60" y1="60" x2="90" y2="86"/>
      </g>
      <circle cx="30" cy="34" r="11" fill="#FFFFFF" stroke="${p.primary}" stroke-width="3"/>
      <circle cx="90" cy="34" r="11" fill="#FFFFFF" stroke="${p.primary}" stroke-width="3"/>
      <circle cx="30" cy="86" r="11" fill="#FFFFFF" stroke="${p.primary}" stroke-width="3"/>
      <circle cx="90" cy="86" r="11" fill="#FFFFFF" stroke="${p.primary}" stroke-width="3"/>
      <circle cx="60" cy="60" r="17" fill="${p.primary}"/>
      <circle cx="60" cy="60" r="7" fill="${p.accent}"/>
    `,
  },
  {
    id: 'icon_timeline_clock',
    nameAr: 'تسلسل زمني وخطوات',
    nameEn: 'Timeline & Sequence',
    category: 'structure_thinking',
    keywords: ['تسلسل', 'مراحل', 'تاريخ', 'سيرة', 'خطوات', 'وقت', 'timeline', 'steps'],
    renderInner: (p) => `
      <circle cx="60" cy="60" r="34" fill="#FFFFFF" stroke="${p.primary}" stroke-width="4.5"/>
      <circle cx="60" cy="60" r="26" fill="none" stroke="${p.accent}" stroke-width="1.8" stroke-dasharray="3 4"/>
      <line x1="60" y1="60" x2="60" y2="38" stroke="${p.primary}" stroke-width="4" stroke-linecap="round"/>
      <line x1="60" y1="60" x2="77" y2="66" stroke="${p.accent}" stroke-width="3.5" stroke-linecap="round"/>
      <circle cx="60" cy="60" r="5" fill="${p.primary}"/>
    `,
  },
  {
    id: 'icon_checklist_rubric',
    nameAr: 'قائمة تقويم ومعايير',
    nameEn: 'Assessment Checklist',
    category: 'structure_thinking',
    keywords: ['تقويم', 'اختبار', 'معايير', 'سؤال', 'تطبيق', 'assessment', 'quiz'],
    renderInner: (p) => `
      <rect x="28" y="22" width="64" height="76" rx="10" fill="#FFFFFF" stroke="${p.primary}" stroke-width="3.5"/>
      <rect x="44" y="15" width="32" height="12" rx="5" fill="${p.accent}"/>
      <path d="M39 45 L44 50 L53 40" fill="none" stroke="${p.emerald}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
      <line x1="60" y1="46" x2="80" y2="46" stroke="${p.primary}" stroke-width="3.2" stroke-linecap="round"/>
      <path d="M39 63 L44 68 L53 58" fill="none" stroke="${p.emerald}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
      <line x1="60" y1="64" x2="80" y2="64" stroke="${p.primary}" stroke-width="3.2" stroke-linecap="round"/>
      <circle cx="45" cy="81" r="4" fill="${p.accent}"/>
      <line x1="60" y1="81" x2="76" y2="81" stroke="${p.primary}" stroke-width="3.2" stroke-linecap="round" opacity="0.6"/>
    `,
  },
  {
    id: 'icon_book_quill',
    nameAr: 'القلم وتدوين المعرفة',
    nameEn: 'Quill & Knowledge',
    category: 'structure_thinking',
    keywords: ['كتابة', 'تعبير', 'لغة', 'نص', 'واجب', 'تأليف', 'writing', 'language'],
    renderInner: (p) => `
      <path d="M88 24 C66 26 48 44 40 70 L32 90 L52 82 C76 72 90 50 88 24 Z" fill="${p.primary}"/>
      <path d="M40 70 L78 34" stroke="${p.accent}" stroke-width="3" stroke-linecap="round"/>
      <path d="M26 92 L88 92" stroke="${p.accent}" stroke-width="4" stroke-linecap="round"/>
    `,
  },
];

/**
 * 14 Curated Editorial Illustrations (600x420 viewBox, text-free, multi-layered)
 * dynamically styled to harmonize with the lesson's DesignConfig palette.
 */
export const SLIDE_ILLUSTRATION_LIBRARY: SlideIllustrationAsset[] = [
  {
    id: 'illus_illuminated_manuscript',
    nameAr: 'المخطوط المضيء والقوس التراثي',
    nameEn: 'Illuminated Manuscript & Arch',
    descriptionAr: 'كتاب مفتوح داخل قوس هندسي مضيء مناسب لنصوص القرآن والحديث والقيم',
    descriptionEn: 'Illuminated open book framed in a geometric archway for religious and humanities lessons',
    category: 'islamic_values',
    keywords: ['قرآن', 'آية', 'حديث', 'مصحف', 'تربية دينية', 'علم', 'قراءة'],
    renderArtwork: (p) => `
      <circle cx="300" cy="185" r="136" fill="url(#libGlow)" opacity="0.32"/>
      <path d="M168 362 L168 188 Q168 78 300 44 Q432 78 432 188 L432 362 Z" fill="none" stroke="${p.accent}" stroke-width="3" opacity="0.6"/>
      <path d="M190 362 L190 192 Q190 100 300 68 Q410 100 410 192 L410 362 Z" fill="${p.primary}" opacity="0.06"/>
      <g transform="translate(300,118)">
        <rect x="-24" y="-24" width="48" height="48" rx="4" fill="${p.accent}"/>
        <rect x="-24" y="-24" width="48" height="48" rx="4" fill="${p.accent}" transform="rotate(45)"/>
        <circle cx="0" cy="0" r="13" fill="${p.primary}"/>
        <circle cx="0" cy="0" r="5" fill="#FFFFFF"/>
      </g>
      <g transform="translate(300,266)">
        <ellipse cx="0" cy="64" rx="152" ry="15" fill="${p.primary}" opacity="0.12"/>
        <path d="M-142 42 L-14 56 L0 45 L14 56 L142 42 L124 -34 Q60 -44 0 -18 Q-60 -44 -124 -34 Z" fill="${p.primary}"/>
        <path d="M-126 34 L-8 45 L-8 -22 Q-62 -44 -112 -26 Z" fill="#FFFFFF" stroke="${p.accent}" stroke-width="2"/>
        <path d="M126 34 L8 45 L8 -22 Q62 -44 112 -26 Z" fill="#FFFDF8" stroke="${p.accent}" stroke-width="2"/>
        <line x1="-96" y1="-6" x2="-26" y2="2" stroke="${p.primary}" stroke-width="3.5" stroke-linecap="round" opacity="0.35"/>
        <line x1="-96" y1="10" x2="-30" y2="18" stroke="${p.primary}" stroke-width="3.5" stroke-linecap="round" opacity="0.25"/>
        <line x1="-92" y1="24" x2="-38" y2="30" stroke="${p.accent}" stroke-width="3.5" stroke-linecap="round" opacity="0.8"/>
        <line x1="26" y1="2" x2="96" y2="-6" stroke="${p.primary}" stroke-width="3.5" stroke-linecap="round" opacity="0.35"/>
        <line x1="30" y1="18" x2="96" y2="10" stroke="${p.primary}" stroke-width="3.5" stroke-linecap="round" opacity="0.25"/>
        <line x1="38" y1="30" x2="92" y2="24" stroke="${p.accent}" stroke-width="3.5" stroke-linecap="round" opacity="0.8"/>
        <rect x="-4" y="-22" width="8" height="69" rx="4" fill="${p.accent}"/>
      </g>
    `,
  },
  {
    id: 'illus_mosque_courtyard_arch',
    nameAr: 'رواق المسجد الأندلسي الهادئ',
    nameEn: 'Andalusian Courtyard Arches',
    descriptionAr: 'مشهد معماري لرواق مسجد وأقواس متدرجة مع أشعة شمس دافئة',
    descriptionEn: 'Serene architectural mosque courtyard with layered arches and warm morning light',
    category: 'islamic_values',
    keywords: ['مسجد', 'صلاة', 'عبادة', 'سيرة', 'حضارة', 'إسلامية', 'أندلسي'],
    renderArtwork: (p) => `
      <circle cx="448" cy="112" r="56" fill="${p.accent}" opacity="0.2"/>
      <circle cx="448" cy="112" r="34" fill="${p.accent}" opacity="0.88"/>
      <!-- Distant Mosque Silhouette -->
      <path d="M60 326 L60 278 Q125 256 190 278 L190 326 Z" fill="${p.primary}" opacity="0.14"/>
      <path d="M210 326 L210 245 Q300 142 390 245 L390 326 Z" fill="${p.primary}" opacity="0.22"/>
      <rect x="166" y="168" width="18" height="158" fill="${p.primary}" opacity="0.2"/>
      <polygon points="175,142 162,170 188,170" fill="${p.accent}" opacity="0.7"/>
      <rect x="416" y="168" width="18" height="158" fill="${p.primary}" opacity="0.2"/>
      <polygon points="425,142 412,170 438,170" fill="${p.accent}" opacity="0.7"/>
      <!-- Foreground Triple Archway -->
      <path d="M56 362 L56 172 Q56 106 135 90 Q214 106 214 172 L214 362 L188 362 L188 184 Q188 134 135 122 Q82 134 82 184 L82 362 Z" fill="${p.primary}" opacity="0.82"/>
      <path d="M214 362 L214 152 Q214 78 300 58 Q386 78 386 152 L386 362 L356 362 L356 168 Q356 112 300 96 Q244 112 244 168 L244 362 Z" fill="${p.primary}"/>
      <path d="M386 362 L386 172 Q386 106 465 90 Q544 106 544 172 L544 362 L518 362 L518 184 Q518 134 465 122 Q412 134 412 184 L412 362 Z" fill="${p.primary}" opacity="0.82"/>
      <!-- Courtyard Reflective Floor -->
      <rect x="40" y="344" width="520" height="30" rx="12" fill="${p.accent}" opacity="0.28"/>
      <line x1="76" y1="358" x2="524" y2="358" stroke="${p.accent}" stroke-width="2.5"/>
    `,
  },
  {
    id: 'illus_lantern_night_reflection',
    nameAr: 'فانوس التأمل والهداية',
    nameEn: 'Lantern of Reflection',
    descriptionAr: 'فانوس تراثي متوهّج محاط بهالة هندسية دافئة للتأمل والقيم الروحية',
    descriptionEn: 'Glowing heritage lantern with delicate geometric constellation lines',
    category: 'islamic_values',
    keywords: ['رمضان', 'هداية', 'تأمل', 'خشوع', 'دعاء', 'فانوس', 'نور'],
    renderArtwork: (p) => `
      <circle cx="300" cy="222" r="142" fill="url(#libGlow)" opacity="0.38"/>
      <circle cx="300" cy="222" r="110" fill="none" stroke="${p.accent}" stroke-width="1.8" stroke-dasharray="6 6" opacity="0.55"/>
      <!-- Hanging Chain -->
      <line x1="300" y1="18" x2="300" y2="96" stroke="${p.primary}" stroke-width="4" stroke-linecap="round"/>
      <circle cx="300" cy="100" r="10" fill="none" stroke="${p.accent}" stroke-width="3.5"/>
      <!-- Lantern Crown -->
      <path d="M242 146 Q300 98 358 146 Z" fill="${p.primary}"/>
      <rect x="234" y="146" width="132" height="12" rx="6" fill="${p.accent}"/>
      <!-- Lantern Body -->
      <path d="M242 158 L358 158 L340 296 L260 296 Z" fill="#FFFDF5" stroke="${p.primary}" stroke-width="5"/>
      <line x1="274" y1="158" x2="282" y2="296" stroke="${p.primary}" stroke-width="3" opacity="0.5"/>
      <line x1="326" y1="158" x2="318" y2="296" stroke="${p.primary}" stroke-width="3" opacity="0.5"/>
      <!-- Inner Warm Flame -->
      <path d="M300 184 Q324 224 300 264 Q276 224 300 184 Z" fill="${p.accent}"/>
      <path d="M300 206 Q312 228 300 250 Q288 228 300 206 Z" fill="#FFFFFF" opacity="0.8"/>
      <!-- Lantern Base -->
      <rect x="248" y="296" width="104" height="16" rx="6" fill="${p.primary}"/>
      <path d="M270 312 L330 312 L314 342 L286 342 Z" fill="${p.accent}"/>
      <!-- Hanging Mini Stars -->
      <line x1="154" y1="18" x2="154" y2="152" stroke="${p.accent}" stroke-width="2" stroke-dasharray="4 4"/>
      <polygon points="154,142 160,157 176,158 164,168 168,183 154,174 140,183 144,168 132,158 148,157" fill="${p.accent}"/>
      <line x1="446" y1="18" x2="446" y2="128" stroke="${p.accent}" stroke-width="2" stroke-dasharray="4 4"/>
      <polygon points="446,120 451,132 464,133 454,141 457,153 446,146 435,153 438,141 428,133 441,132" fill="${p.primary}" opacity="0.8"/>
    `,
  },
  {
    id: 'illus_scales_ethics',
    nameAr: 'ميزان العدل والأخلاق',
    nameEn: 'Scales of Ethics & Justice',
    descriptionAr: 'ميزان متوازن برمزية الإنصاف والأمانة والحقوق والواجبات',
    descriptionEn: 'Balanced ceremonial scales symbolizing justice, trust, and civic responsibility',
    category: 'islamic_values',
    keywords: ['عدل', 'أمانة', 'حقوق', 'واجبات', 'مسؤولية', 'إنصاف', 'ميزان'],
    renderArtwork: (p) => `
      <circle cx="300" cy="205" r="142" fill="url(#libGlow)" opacity="0.28"/>
      <ellipse cx="300" cy="350" rx="140" ry="14" fill="${p.primary}" opacity="0.12"/>
      <rect x="228" y="322" width="144" height="22" rx="11" fill="${p.primary}"/>
      <rect x="255" y="302" width="90" height="22" rx="8" fill="${p.primaryDark}"/>
      <rect x="292" y="106" width="16" height="198" rx="8" fill="${p.primary}"/>
      <circle cx="300" cy="96" r="18" fill="${p.accent}"/>
      <circle cx="300" cy="96" r="7" fill="#FFFFFF"/>
      <rect x="135" y="122" width="330" height="12" rx="6" fill="${p.accent}"/>
      <circle cx="155" cy="128" r="8" fill="${p.primary}"/>
      <circle cx="445" cy="128" r="8" fill="${p.primary}"/>
      <line x1="155" y1="136" x2="112" y2="232" stroke="${p.primary}" stroke-width="3" opacity="0.65"/>
      <line x1="155" y1="136" x2="198" y2="232" stroke="${p.primary}" stroke-width="3" opacity="0.65"/>
      <path d="M98 232 Q155 282 212 232 Z" fill="${p.primary}"/>
      <rect x="96" y="226" width="118" height="10" rx="5" fill="${p.accent}"/>
      <circle cx="155" cy="212" r="15" fill="${p.accentSoft}" stroke="${p.accent}" stroke-width="3"/>
      <line x1="445" y1="136" x2="402" y2="232" stroke="${p.primary}" stroke-width="3" opacity="0.65"/>
      <line x1="445" y1="136" x2="488" y2="232" stroke="${p.primary}" stroke-width="3" opacity="0.65"/>
      <path d="M388 232 Q445 282 502 232 Z" fill="${p.primary}"/>
      <rect x="386" y="226" width="118" height="10" rx="5" fill="${p.accent}"/>
      <circle cx="445" cy="212" r="15" fill="${p.accentSoft}" stroke="${p.accent}" stroke-width="3"/>
    `,
  },
  {
    id: 'illus_community_bridge',
    nameAr: 'التكافل الأسري والمجتمعي',
    nameEn: 'Family & Community Harmony',
    descriptionAr: 'ترابط القيم الأسرية والبر والتعاون حول شجرة عطاء مثمرة',
    descriptionEn: 'Symbolic community arch and tree of care for family values and social solidarity',
    category: 'islamic_values',
    keywords: ['بر الوالدين', 'أسرة', 'مجتمع', 'تعاون', 'صلة الرحم', 'تكافل', 'رحمة'],
    renderArtwork: (p) => `
      <circle cx="300" cy="192" r="138" fill="url(#libGlow)" opacity="0.28"/>
      <!-- Protective Bridge Arch -->
      <path d="M90 330 Q300 220 510 330" fill="none" stroke="${p.accent}" stroke-width="8" stroke-linecap="round"/>
      <path d="M126 330 Q300 250 474 330" fill="none" stroke="${p.primary}" stroke-width="3" opacity="0.35"/>
      <!-- Tree of Giving -->
      <rect x="291" y="182" width="18" height="114" rx="8" fill="${p.primary}"/>
      <circle cx="300" cy="152" r="54" fill="${p.emerald}" opacity="0.9"/>
      <circle cx="256" cy="176" r="36" fill="${p.emerald}" opacity="0.82"/>
      <circle cx="344" cy="176" r="36" fill="${p.emerald}" opacity="0.82"/>
      <circle cx="282" cy="138" r="8" fill="${p.accent}"/>
      <circle cx="322" cy="148" r="7" fill="${p.accentSoft}"/>
      <circle cx="300" cy="172" r="8" fill="${p.accent}"/>
      <!-- Connected Community Figures -->
      <circle cx="164" cy="264" r="16" fill="${p.primary}"/>
      <path d="M142 322 Q164 282 186 322 Z" fill="${p.primary}"/>
      <circle cx="436" cy="264" r="16" fill="${p.primary}"/>
      <path d="M414 322 Q436 282 458 322 Z" fill="${p.primary}"/>
      <circle cx="300" cy="284" r="14" fill="${p.accent}"/>
      <path d="M278 334 Q300 298 322 334 Z" fill="${p.accent}"/>
    `,
  },
  {
    id: 'illus_inquiry_discovery',
    nameAr: 'الاستقصاء وبناء الفرضيات',
    nameEn: 'Active Inquiry & Discovery',
    descriptionAr: 'مصباح التفكير وبطاقات الفرضيات المترابطة للأنشطة الصفية',
    descriptionEn: 'Central inquiry beacon linking student hypothesis cards for active learning slides',
    category: 'active_inquiry',
    keywords: ['استقصاء', 'نشاط', 'فرضية', 'تفكير', 'سؤال', 'تهيئة'],
    renderArtwork: (p) => `
      <circle cx="300" cy="185" r="140" fill="url(#libGlow)" opacity="0.3"/>
      <rect x="78" y="220" width="140" height="112" rx="14" fill="#FFFFFF" stroke="${p.primary}" stroke-width="3"/>
      <rect x="96" y="242" width="76" height="10" rx="5" fill="${p.accent}"/>
      <rect x="96" y="264" width="102" height="8" rx="4" fill="${p.primary}" opacity="0.22"/>
      <rect x="96" y="282" width="88" height="8" rx="4" fill="${p.primary}" opacity="0.22"/>
      <rect x="96" y="300" width="66" height="8" rx="4" fill="${p.emerald}" opacity="0.45"/>
      <rect x="382" y="220" width="140" height="112" rx="14" fill="#FFFFFF" stroke="${p.accent}" stroke-width="3"/>
      <rect x="400" y="242" width="76" height="10" rx="5" fill="${p.primary}"/>
      <rect x="400" y="264" width="102" height="8" rx="4" fill="${p.primary}" opacity="0.22"/>
      <rect x="400" y="282" width="88" height="8" rx="4" fill="${p.primary}" opacity="0.22"/>
      <rect x="400" y="300" width="66" height="8" rx="4" fill="${p.accent}" opacity="0.6"/>
      <circle cx="300" cy="156" r="66" fill="${p.primary}"/>
      <path d="M273 148 A27 27 0 1 1 327 148 C327 165 314 173 312 188 L288 188 C286 173 273 165 273 148 Z" fill="${p.accent}"/>
      <rect x="288" y="194" width="24" height="8" rx="4" fill="#FFFFFF"/>
      <rect x="292" y="206" width="16" height="6" rx="3" fill="${p.accentSoft}"/>
      <path d="M218 264 Q260 250 280 222" fill="none" stroke="${p.accent}" stroke-width="3.5" stroke-dasharray="6 5"/>
      <path d="M382 264 Q340 250 320 222" fill="none" stroke="${p.accent}" stroke-width="3.5" stroke-dasharray="6 5"/>
    `,
  },
  {
    id: 'illus_objectives_stairway',
    nameAr: 'سلّم مخرجات التعلم المتدرجة',
    nameEn: 'Bloom Objectives Pathway',
    descriptionAr: 'درجات تصاعدية تقود إلى تحقيق أهداف الدرس وفق تصنيف بلوم',
    descriptionEn: 'Ascending learning milestones aligned with Bloom taxonomy levels',
    category: 'active_inquiry',
    keywords: ['أهداف', 'مخرجات', 'بلوم', 'تدرج', 'تخطيط', 'مهارات'],
    renderArtwork: (p) => `
      <path d="M75 332 Q180 315 245 245 T420 155 T515 86" fill="none" stroke="${p.accent}" stroke-width="6" stroke-dasharray="10 8" stroke-linecap="round"/>
      <rect x="92" y="286" width="78" height="66" rx="12" fill="${p.primary}" opacity="0.7"/>
      <rect x="204" y="230" width="78" height="122" rx="12" fill="${p.primary}" opacity="0.84"/>
      <rect x="316" y="174" width="78" height="178" rx="12" fill="${p.primary}"/>
      <rect x="428" y="116" width="78" height="236" rx="12" fill="${p.emerald}"/>
      <circle cx="131" cy="286" r="14" fill="${p.accent}" stroke="#FFFFFF" stroke-width="4"/>
      <circle cx="243" cy="230" r="14" fill="${p.accent}" stroke="#FFFFFF" stroke-width="4"/>
      <circle cx="355" cy="174" r="14" fill="${p.accent}" stroke="#FFFFFF" stroke-width="4"/>
      <circle cx="467" cy="116" r="18" fill="${p.accent}" stroke="#FFFFFF" stroke-width="4"/>
      <polygon points="467,58 474,75 492,76 478,87 482,104 467,94 452,104 456,87 442,76 460,75" fill="${p.accent}"/>
    `,
  },
  {
    id: 'illus_collaborative_circle',
    nameAr: 'حلقة النقاش والتعلم التعاوني',
    nameEn: 'Collaborative Dialogue Table',
    descriptionAr: 'أيقونات طلاب متفاعلين حول طاولة حوار صفية وبناء المعرفة الجماعي',
    descriptionEn: 'Four collaborative student stations connected around a central classroom discussion hub',
    category: 'active_inquiry',
    keywords: ['تعاوني', 'مجموعات', 'نقاش', 'حوار', 'مشاركة', 'نشاط صفي'],
    renderArtwork: (p) => `
      <circle cx="300" cy="210" r="128" fill="none" stroke="${p.accent}" stroke-width="3" stroke-dasharray="8 8" opacity="0.6"/>
      <circle cx="300" cy="210" r="72" fill="${p.primary}"/>
      <circle cx="300" cy="210" r="54" fill="none" stroke="${p.accent}" stroke-width="2.5"/>
      <!-- Central Dialogue Bubbles -->
      <rect x="266" y="186" width="46" height="28" rx="8" fill="#FFFFFF"/>
      <rect x="288" y="206" width="46" height="28" rx="8" fill="${p.accent}"/>
      <!-- Four Group Stations -->
      <g>
        <circle cx="152" cy="126" r="32" fill="#FFFFFF" stroke="${p.primary}" stroke-width="4"/>
        <circle cx="152" cy="118" r="10" fill="${p.primary}"/>
        <path d="M135 144 Q152 128 169 144 Z" fill="${p.accent}"/>
      </g>
      <g>
        <circle cx="448" cy="126" r="32" fill="#FFFFFF" stroke="${p.primary}" stroke-width="4"/>
        <circle cx="448" cy="118" r="10" fill="${p.primary}"/>
        <path d="M431 144 Q448 128 465 144 Z" fill="${p.emerald}"/>
      </g>
      <g>
        <circle cx="152" cy="294" r="32" fill="#FFFFFF" stroke="${p.primary}" stroke-width="4"/>
        <circle cx="152" cy="286" r="10" fill="${p.primary}"/>
        <path d="M135 312 Q152 296 169 312 Z" fill="${p.emerald}"/>
      </g>
      <g>
        <circle cx="448" cy="294" r="32" fill="#FFFFFF" stroke="${p.primary}" stroke-width="4"/>
        <circle cx="448" cy="286" r="10" fill="${p.primary}"/>
        <path d="M431 312 Q448 296 465 312 Z" fill="${p.accent}"/>
      </g>
    `,
  },
  {
    id: 'illus_verified_answer_crest',
    nameAr: 'درع الإجابة النموذجية الموثّقة',
    nameEn: 'Verified Model Answer Shield',
    descriptionAr: 'درع زمردي مذهّب يبرز الشريحة الثانية (الإجابة النموذجية والتعليل)',
    descriptionEn: 'Emerald and gold verification crest built for Model Answer & Feedback slides',
    category: 'active_inquiry',
    keywords: ['إجابة', 'نموذجية', 'تغذية راجعة', 'دليل', 'تعليل', 'الشريحة المزدوجة'],
    renderArtwork: (p) => `
      <circle cx="300" cy="206" r="144" fill="#10B981" opacity="0.14"/>
      <path d="M300 62 L422 110 L422 214 C422 288 366 336 300 358 C234 336 178 288 178 214 L178 110 Z" fill="${p.emerald}"/>
      <path d="M300 82 L402 122 L402 212 C402 274 355 316 300 336 C245 316 198 274 198 212 L198 122 Z" fill="none" stroke="${p.accent}" stroke-width="3.2"/>
      <path d="M246 208 L286 248 L362 164" fill="none" stroke="#FFFFFF" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="118" cy="154" r="14" fill="${p.accent}"/>
      <circle cx="482" cy="154" r="14" fill="${p.accent}"/>
      <circle cx="136" cy="288" r="9" fill="${p.emerald}" opacity="0.45"/>
      <circle cx="464" cy="288" r="9" fill="${p.emerald}" opacity="0.45"/>
    `,
  },
  {
    id: 'illus_mindmap_synthesis',
    nameAr: 'خريطة المفاهيم وربط الخلاصة',
    nameEn: 'Concept Mind Map Synthesis',
    descriptionAr: 'عقدة مركزية مرتبطة بأربعة محاور فرعية لعرض خلاصة الدرس',
    descriptionEn: 'Central synthesis hub radiating to four concept nodes for summary slides',
    category: 'structure_thinking',
    keywords: ['خلاصة', 'خريطة ذهنية', 'مفاهيم', 'مقارنة', 'تنظيم'],
    renderArtwork: (p) => `
      <g stroke="${p.accent}" stroke-width="4" stroke-linecap="round">
        <line x1="300" y1="210" x2="142" y2="116"/>
        <line x1="300" y1="210" x2="458" y2="116"/>
        <line x1="300" y1="210" x2="142" y2="304"/>
        <line x1="300" y1="210" x2="458" y2="304"/>
      </g>
      <circle cx="142" cy="116" r="44" fill="#FFFFFF" stroke="${p.primary}" stroke-width="4"/>
      <circle cx="142" cy="116" r="16" fill="${p.accent}"/>
      <circle cx="458" cy="116" r="44" fill="#FFFFFF" stroke="${p.primary}" stroke-width="4"/>
      <circle cx="458" cy="116" r="16" fill="${p.emerald}"/>
      <circle cx="142" cy="304" r="44" fill="#FFFFFF" stroke="${p.primary}" stroke-width="4"/>
      <circle cx="142" cy="304" r="16" fill="${p.emerald}"/>
      <circle cx="458" cy="304" r="44" fill="#FFFFFF" stroke="${p.primary}" stroke-width="4"/>
      <circle cx="458" cy="304" r="16" fill="${p.accent}"/>
      <circle cx="300" cy="210" r="64" fill="${p.primary}"/>
      <circle cx="300" cy="210" r="48" fill="none" stroke="${p.accent}" stroke-width="3" stroke-dasharray="6 5"/>
      <polygon points="300,178 328,210 300,242 272,210" fill="${p.accent}"/>
    `,
  },
  {
    id: 'illus_reflection_horizon',
    nameAr: 'وسام التطبيق الحياتي والختام',
    nameEn: 'Closing Reflection & Growth',
    descriptionAr: 'وسام تميّز مشرق يختتم الدرس ويربط المعرفة بالسلوك العملي',
    descriptionEn: 'Radiant achievement crest for closing reflection and real-world transfer slides',
    category: 'structure_thinking',
    keywords: ['خاتمة', 'تقويم ختامي', 'تطبيق حياتي', 'تعزيز', 'نمو'],
    renderArtwork: (p) => `
      <circle cx="300" cy="202" r="144" fill="url(#libGlow)" opacity="0.3"/>
      <polygon points="246,252 286,264 264,352 240,328 214,346" fill="${p.primary}"/>
      <polygon points="354,252 314,264 336,352 360,328 386,346" fill="${p.primary}"/>
      <circle cx="300" cy="184" r="90" fill="${p.emerald}"/>
      <circle cx="300" cy="184" r="74" fill="none" stroke="${p.accent}" stroke-width="3.5"/>
      <polygon points="300,126 315,162 354,165 324,190 333,228 300,207 267,228 276,190 246,165 285,162" fill="${p.accent}"/>
    `,
  },
  {
    id: 'illus_photosynthesis_botany',
    nameAr: 'الطبيعة والبناء الضوئي',
    nameEn: 'Botanical & Ecological Science',
    descriptionAr: 'ورقة نباتية وأشعة شمس وقطرات ماء مناسبة لدروس العلوم والبيئة',
    descriptionEn: 'Botanical leaf, golden sunlight rays, and oxygen droplets for biology and ecology',
    category: 'science_nature',
    keywords: ['نبات', 'بناء ضوئي', 'بيئة', 'أحياء', 'طبيعة', 'شجر', 'ماء'],
    renderArtwork: (p) => `
      <circle cx="470" cy="95" r="52" fill="${p.accent}" opacity="0.22"/>
      <circle cx="470" cy="95" r="34" fill="${p.accent}"/>
      <g stroke="${p.accent}" stroke-width="4" stroke-linecap="round" opacity="0.65">
        <line x1="425" y1="132" x2="365" y2="178"/>
        <line x1="445" y1="145" x2="405" y2="200"/>
        <line x1="408" y1="108" x2="345" y2="132"/>
      </g>
      <ellipse cx="265" cy="356" rx="145" ry="14" fill="${p.primary}" opacity="0.1"/>
      <path d="M115 335 Q135 160 320 120 Q415 100 420 175 Q410 315 245 340 Q168 350 115 335 Z" fill="${p.emerald}"/>
      <path d="M115 335 Q245 255 415 142" fill="none" stroke="${p.accentSoft}" stroke-width="5" stroke-linecap="round"/>
      <path d="M195 288 Q210 225 255 190" fill="none" stroke="${p.accentSoft}" stroke-width="3" stroke-linecap="round" opacity="0.75"/>
      <path d="M265 242 Q315 245 352 225" fill="none" stroke="${p.accentSoft}" stroke-width="3" stroke-linecap="round" opacity="0.75"/>
      <circle cx="155" cy="145" r="14" fill="#FFFFFF" stroke="${p.emerald}" stroke-width="3"/>
      <circle cx="192" cy="108" r="10" fill="#FFFFFF" stroke="${p.accent}" stroke-width="3"/>
      <path d="M462 245 C462 245 486 278 486 294 A24 24 0 1 1 438 294 C438 278 462 245 462 245 Z" fill="${p.primary}" opacity="0.88"/>
    `,
  },
  {
    id: 'illus_laboratory_physics',
    nameAr: 'المختبر العلمي والذرة',
    nameEn: 'Physics & Atomic Lab',
    descriptionAr: 'مدارات ذرية ودورق تجارب علمية لدروس الفيزياء والكيمياء',
    descriptionEn: 'Orbital physics structure paired with laboratory elements for STEM subjects',
    category: 'science_nature',
    keywords: ['ذرة', 'فيزياء', 'كيمياء', 'مختبر', 'طاقة', 'تجربة', 'علوم'],
    renderArtwork: (p) => `
      <circle cx="300" cy="210" r="146" fill="url(#libGlow)" opacity="0.24"/>
      <g transform="translate(300,206)">
        <ellipse cx="0" cy="0" rx="146" ry="52" fill="none" stroke="${p.primary}" stroke-width="4" opacity="0.78"/>
        <ellipse cx="0" cy="0" rx="146" ry="52" fill="none" stroke="${p.accent}" stroke-width="4" transform="rotate(60)" opacity="0.88"/>
        <ellipse cx="0" cy="0" rx="146" ry="52" fill="none" stroke="${p.emerald}" stroke-width="4" transform="rotate(-60)" opacity="0.78"/>
        <circle cx="0" cy="0" r="30" fill="${p.primary}"/>
        <circle cx="-9" cy="-8" r="9" fill="${p.accent}"/>
        <circle cx="10" cy="8" r="8" fill="#10B981"/>
        <circle cx="8" cy="-10" r="6" fill="#FFFFFF" opacity="0.75"/>
        <circle cx="146" cy="0" r="10" fill="${p.accent}"/>
        <circle cx="-73" cy="126" r="10" fill="${p.emerald}"/>
        <circle cx="-73" cy="-126" r="10" fill="${p.primary}"/>
      </g>
    `,
  },
  {
    id: 'illus_earth_civilization',
    nameAr: 'العالم والحضارة والجغرافيا',
    nameEn: 'Globe & World Civilization',
    descriptionAr: 'كرة أرضية وبوصلة معمارية لدروس التاريخ والجغرافيا والدراسات الاجتماعية',
    descriptionEn: 'Stylized globe and compass rose for history, geography, and social studies',
    category: 'science_nature',
    keywords: ['جغرافيا', 'تاريخ', 'حضارة', 'عالم', 'خريطة', 'أرض', 'اجتماعيات'],
    renderArtwork: (p) => `
      <circle cx="300" cy="210" r="145" fill="url(#libGlow)" opacity="0.25"/>
      <ellipse cx="300" cy="358" rx="125" ry="12" fill="${p.primary}" opacity="0.1"/>
      <circle cx="300" cy="205" r="118" fill="${p.primary}"/>
      <ellipse cx="300" cy="205" rx="56" ry="118" fill="none" stroke="${p.accent}" stroke-width="2.5" opacity="0.75"/>
      <ellipse cx="300" cy="205" rx="118" ry="44" fill="none" stroke="${p.accent}" stroke-width="2.5" opacity="0.75"/>
      <line x1="182" y1="205" x2="418" y2="205" stroke="#FFFFFF" stroke-width="2" opacity="0.45"/>
      <line x1="300" y1="87" x2="300" y2="323" stroke="#FFFFFF" stroke-width="2" opacity="0.45"/>
      <path d="M242 150 Q275 135 305 152 Q320 175 292 194 Q256 196 242 150 Z" fill="#10B981" opacity="0.88"/>
      <path d="M318 212 Q355 202 375 232 Q364 268 325 262 Q308 242 318 212 Z" fill="${p.accent}" opacity="0.92"/>
      <circle cx="442" cy="112" r="24" fill="#FFFFFF" stroke="${p.accent}" stroke-width="3"/>
      <polygon points="442,95 449,112 442,129 435,112" fill="${p.primary}"/>
    `,
  },
];

export function findLibraryIconById(iconId?: string): SlideIconAsset | undefined {
  if (!iconId) return undefined;
  return SLIDE_ICON_LIBRARY.find((ic) => ic.id === iconId);
}

export function findLibraryIllustrationById(assetId?: string): SlideIllustrationAsset | undefined {
  if (!assetId) return undefined;
  return SLIDE_ILLUSTRATION_LIBRARY.find((il) => il.id === assetId);
}

/**
 * Renders a curated SVG icon badge (120x120) styled to the active lesson's DesignConfig.
 */
export function renderLibraryIconSvg(
  iconId: string,
  design?: Partial<DesignConfig>,
  isAnswerSlide = false
): string | null {
  const icon = findLibraryIconById(iconId);
  if (!icon) return null;
  const p = resolveThemeSvgPalette(design, isAnswerSlide);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120">
  <defs>
    <linearGradient id="icBg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${p.bgTop}"/>
      <stop offset="100%" stop-color="${p.bgBottom}"/>
    </linearGradient>
  </defs>
  <rect x="4" y="4" width="112" height="112" rx="24" fill="url(#icBg)" stroke="${p.accent}" stroke-width="3"/>
  ${icon.renderInner(p)}
</svg>`;
}

/**
 * Renders a curated 600x420 editorial illustration styled to the active lesson's DesignConfig.
 */
export function renderLibraryIllustrationSvg(
  assetId: string,
  design?: Partial<DesignConfig>,
  isAnswerSlide = false
): string | null {
  const item = findLibraryIllustrationById(assetId);
  if (!item) return null;
  const p = resolveThemeSvgPalette(design, isAnswerSlide);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 420" width="600" height="420">
  <defs>
    <linearGradient id="libCanvas" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${p.bgTop}"/>
      <stop offset="100%" stop-color="${p.bgBottom}"/>
    </linearGradient>
    <radialGradient id="libGlow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="${p.accent}" stop-opacity="0.72"/>
      <stop offset="100%" stop-color="${p.accent}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect x="0" y="0" width="600" height="420" rx="24" fill="url(#libCanvas)"/>
  <g opacity="0.055" stroke="${p.primary}" stroke-width="1">
    <line x1="0" y1="84" x2="600" y2="84"/>
    <line x1="0" y1="168" x2="600" y2="168"/>
    <line x1="0" y1="252" x2="600" y2="252"/>
    <line x1="0" y1="336" x2="600" y2="336"/>
    <line x1="120" y1="0" x2="120" y2="420"/>
    <line x1="240" y1="0" x2="240" y2="420"/>
    <line x1="360" y1="0" x2="360" y2="420"/>
    <line x1="480" y1="0" x2="480" y2="420"/>
  </g>
  ${item.renderArtwork(p)}
  <rect x="10" y="10" width="580" height="400" rx="18" fill="none" stroke="${p.accent}" stroke-width="2" opacity="0.42"/>
</svg>`;
}

/**
 * Recommends the best matching curated SVG Icon ID for any slide based on its role, title, and subject.
 */
export function recommendIconIdForSlide(slide: PresentationSlide, subject = ''): string {
  const combined = `${subject} ${slide.title} ${slide.subtitle || ''} ${slide.sacredCitation || ''} ${(slide.bullets || []).join(' ')}`.toLowerCase();

  if (slide.slideRole === 'closing_answer') return 'icon_trophy_growth';
  if (slide.layout === 'answer_feedback' || slide.slideRole === 'answer_feedback') return 'icon_verified_shield';
  if (slide.layout === 'objectives' || slide.slideRole === 'objectives') return 'icon_target_objectives';
  if (slide.layout === 'summary' || slide.slideRole === 'summary') return 'icon_mindmap_nodes';
  if (slide.layout === 'warmup' || slide.slideRole === 'warmup') return 'icon_lightbulb_idea';
  if (slide.layout === 'assessment' || slide.slideRole === 'closing_question') return 'icon_checklist_rubric';
  if (slide.layout === 'quiz') return 'icon_compass_inquiry';

  if (/(ميزان|عدل|أمانة|إنصاف|حقوق|justice|scale)/i.test(combined)) return 'icon_justice_scales';
  if (/(بر الوالدين|إحسان|رحمة|صدقة|زكاة|أسرة|تعاون)/i.test(combined)) return 'icon_helping_hands';
  if (/(مسجد|صلاة|عبادة|أندلس)/i.test(combined)) return 'icon_mosque_dome';
  if (/(قرآن|آية|سورة|حديث|تفسير|فقه|دين|إسلام)/i.test(combined)) return 'icon_open_mushaf';
  if (/(نبات|بناء ضوئي|بيئة|شجر|أحياء)/i.test(combined)) return 'icon_botanical_leaf';
  if (/(ذرة|فيزياء|طاقة|مغناطيس)/i.test(combined)) return 'icon_atom_science';
  if (/(مختبر|كيمياء|تجربة|تفاعل)/i.test(combined)) return 'icon_lab_flask';
  if (/(جغرافيا|أرض|خريطة|عالم|تاريخ)/i.test(combined)) return 'icon_earth_globe';
  if (slide.layout === 'activity' || slide.slideRole === 'inquiry_activity') return 'icon_dialogue_chat';
  if (slide.layout === 'diagram_flow') return 'icon_timeline_clock';
  return 'icon_crescent_star';
}
