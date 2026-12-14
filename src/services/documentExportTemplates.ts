export type DocumentExportTemplateId =
  | 'official_classic'
  | 'modern_colorful'
  | 'modern_emerald'
  | 'modern_indigo';

export interface DocumentExportTemplateColors {
  primary: string;
  primaryDark: string;
  secondary: string;
  accent: string;
  bannerGradientCss: string;
  bannerText: string;
  bannerEyebrow: string;
  bannerSubtext: string;
  metaFill: string;
  metaSubFill: string;
  metaBorder: string;
  rowAltFill: string;
  tableHeaderFill: string;
  tableHeaderBorder: string;
  tableBorder: string;
  cardHeaderFill: string;
  cardHeaderText: string;
  cardBorder: string;
  badgeBg: string;
  badgeBorder: string;
  badgeText: string;
  totalFill: string;
  totalBorder: string;
  textDark: string;
  textMuted: string;
  /** Four harmonious section header colors for Student Worksheets (Warmup, Activity, Assessment, Homework) */
  worksheetSections: [
    { headBg: string; headText: string; border: string; softBg: string },
    { headBg: string; headText: string; border: string; softBg: string },
    { headBg: string; headText: string; border: string; softBg: string },
    { headBg: string; headText: string; border: string; softBg: string },
  ];
}

export interface DocumentExportTemplate {
  id: DocumentExportTemplateId;
  family: 'classic' | 'modern';
  nameAr: string;
  nameEn: string;
  shortNameAr: string;
  shortNameEn: string;
  descAr: string;
  descEn: string;
  previewSwatches: [string, string, string];
  colors: DocumentExportTemplateColors;
}

export const DOCUMENT_EXPORT_TEMPLATE_STORAGE_KEY = 'smart_teacher_doc_export_template_v1';
export const LAST_MODERN_TEMPLATE_STORAGE_KEY = 'smart_teacher_doc_export_last_modern_v1';

export const DOCUMENT_EXPORT_TEMPLATES: DocumentExportTemplate[] = [
  {
    id: 'official_classic',
    family: 'classic',
    nameAr: 'القالب الرسمي الكلاسيكي',
    nameEn: 'Official Classic',
    shortNameAr: 'رسمي كلاسيكي',
    shortNameEn: 'Official Classic',
    descAr: 'كحلي أكاديمي وذهبي تراثي معتمد للتوجيه والإشراف التربوي والأرشفة الرسمية.',
    descEn: 'Formal academic navy and heritage gold layout ideal for school supervision and archiving.',
    previewSwatches: ['#0B1F3A', '#C6A253', '#FFFDF8'],
    colors: {
      primary: '0B1F3A',
      primaryDark: '071529',
      secondary: 'C6A253',
      accent: 'A58032',
      bannerGradientCss: '#0B1F3A',
      bannerText: 'FFFFFF',
      bannerEyebrow: 'D8BA75',
      bannerSubtext: 'E2E8F0',
      metaFill: 'FFFDF8',
      metaSubFill: 'F7F9FC',
      metaBorder: 'C6A253',
      rowAltFill: 'F7F9FC',
      tableHeaderFill: '0B1F3A',
      tableHeaderBorder: '1E3A5F',
      tableBorder: 'CBD5E1',
      cardHeaderFill: 'F1F5F9',
      cardHeaderText: '0B1F3A',
      cardBorder: 'CBD5E1',
      badgeBg: 'F8F3E6',
      badgeBorder: 'C6A253',
      badgeText: '0B1F3A',
      totalFill: 'F8F3E6',
      totalBorder: 'C6A253',
      textDark: '1E293B',
      textMuted: '475569',
      worksheetSections: [
        { headBg: '0B1F3A', headText: 'FFFFFF', border: 'CBD5E1', softBg: 'F8FAFC' },
        { headBg: '0B1F3A', headText: 'FFFFFF', border: 'CBD5E1', softBg: 'F8FAFC' },
        { headBg: '0B1F3A', headText: 'FFFFFF', border: 'CBD5E1', softBg: 'F8FAFC' },
        { headBg: '0B1F3A', headText: 'FFFFFF', border: 'CBD5E1', softBg: 'F7F9FC' },
      ],
    },
  },
  {
    id: 'modern_colorful',
    family: 'modern',
    nameAr: 'عصري ملوّن · فيروزي وسماوي',
    nameEn: 'Modern Colorful · Teal & Sky',
    shortNameAr: 'عصري فيروزي',
    shortNameEn: 'Modern Teal',
    descAr: 'تصميم حديث مشرق بتدرّج فيروزي وسماوي وأقسام ملوّنة تبرز الأهداف والأنشطة بوضوح.',
    descEn: 'Fresh teal-and-sky palette with color-coded sections and soft tinted tables.',
    previewSwatches: ['#0F766E', '#0284C7', '#F59E0B'],
    colors: {
      primary: '0F766E',
      primaryDark: '115E59',
      secondary: '0284C7',
      accent: 'D97706',
      bannerGradientCss: 'linear-gradient(135deg, #0F766E 0%, #0284C7 100%)',
      bannerText: 'FFFFFF',
      bannerEyebrow: 'FDE68A',
      bannerSubtext: 'E0F2FE',
      metaFill: 'F0FDFA',
      metaSubFill: 'EFF6FF',
      metaBorder: '2DD4BF',
      rowAltFill: 'F0F9FF',
      tableHeaderFill: '0F766E',
      tableHeaderBorder: '0D9488',
      tableBorder: '99F6E4',
      cardHeaderFill: 'CCFBF1',
      cardHeaderText: '115E59',
      cardBorder: '5EEAD4',
      badgeBg: 'E0F2FE',
      badgeBorder: '38BDF8',
      badgeText: '0369A1',
      totalFill: 'FEF3C7',
      totalBorder: 'F59E0B',
      textDark: '0F172A',
      textMuted: '475569',
      worksheetSections: [
        { headBg: '0F766E', headText: 'FFFFFF', border: '5EEAD4', softBg: 'F0FDFA' },
        { headBg: '0284C7', headText: 'FFFFFF', border: '7DD3FC', softBg: 'F0F9FF' },
        { headBg: 'D97706', headText: 'FFFFFF', border: 'FCD34D', softBg: 'FFFBEB' },
        { headBg: '4F46E5', headText: 'FFFFFF', border: 'A5B4FC', softBg: 'EEF2FF' },
      ],
    },
  },
  {
    id: 'modern_emerald',
    family: 'modern',
    nameAr: 'عصري ملوّن · زمردي ومرجاني',
    nameEn: 'Modern Colorful · Emerald & Coral',
    shortNameAr: 'عصري زمردي',
    shortNameEn: 'Modern Emerald',
    descAr: 'ألوان تربوية حيوية تجمع الأخضر الزمردي مع لمسات مرجانية دافئة مثالية لأوراق العمل.',
    descEn: 'Lively educational emerald paired with warm coral accents tailored for active worksheets.',
    previewSwatches: ['#047857', '#E11D48', '#F59E0B'],
    colors: {
      primary: '047857',
      primaryDark: '065F46',
      secondary: '0D9488',
      accent: 'E11D48',
      bannerGradientCss: 'linear-gradient(135deg, #047857 0%, #0D9488 65%, #14B8A6 100%)',
      bannerText: 'FFFFFF',
      bannerEyebrow: 'FDE68A',
      bannerSubtext: 'D1FAE5',
      metaFill: 'ECFDF5',
      metaSubFill: 'FFF1F2',
      metaBorder: '34D399',
      rowAltFill: 'F0FDF4',
      tableHeaderFill: '047857',
      tableHeaderBorder: '059669',
      tableBorder: 'A7F3D0',
      cardHeaderFill: 'D1FAE5',
      cardHeaderText: '065F46',
      cardBorder: '6EE7B7',
      badgeBg: 'FFE4E6',
      badgeBorder: 'FB7185',
      badgeText: '9F1239',
      totalFill: 'FEF3C7',
      totalBorder: 'F59E0B',
      textDark: '0F172A',
      textMuted: '475569',
      worksheetSections: [
        { headBg: '047857', headText: 'FFFFFF', border: '6EE7B7', softBg: 'ECFDF5' },
        { headBg: '0891B2', headText: 'FFFFFF', border: '67E8F9', softBg: 'ECFEFF' },
        { headBg: 'E11D48', headText: 'FFFFFF', border: 'FDA4AF', softBg: 'FFF1F2' },
        { headBg: 'D97706', headText: 'FFFFFF', border: 'FCD34D', softBg: 'FFFBEB' },
      ],
    },
  },
  {
    id: 'modern_indigo',
    family: 'modern',
    nameAr: 'عصري ملوّن · نيلي وبنفسجي',
    nameEn: 'Modern Colorful · Indigo & Violet',
    shortNameAr: 'عصري نيلي',
    shortNameEn: 'Modern Indigo',
    descAr: 'تباين عصري أنيق باللون النيلي والبنفسجي الهادئ مناسب للعروض الرقمية والطباعة الملوّنة.',
    descEn: 'Contemporary indigo and calm violet palette crafted for crisp digital and color prints.',
    previewSwatches: ['#3730A3', '#7C3AED', '#0EA5E9'],
    colors: {
      primary: '3730A3',
      primaryDark: '312E81',
      secondary: '7C3AED',
      accent: '0EA5E9',
      bannerGradientCss: 'linear-gradient(135deg, #3730A3 0%, #6D28D9 60%, #0EA5E9 100%)',
      bannerText: 'FFFFFF',
      bannerEyebrow: 'BAE6FD',
      bannerSubtext: 'E0E7FF',
      metaFill: 'EEF2FF',
      metaSubFill: 'F5F3FF',
      metaBorder: '818CF8',
      rowAltFill: 'F5F3FF',
      tableHeaderFill: '3730A3',
      tableHeaderBorder: '4F46E5',
      tableBorder: 'C7D2FE',
      cardHeaderFill: 'E0E7FF',
      cardHeaderText: '312E81',
      cardBorder: 'A5B4FC',
      badgeBg: 'EDE9FE',
      badgeBorder: 'A78BFA',
      badgeText: '5B21B6',
      totalFill: 'E0F2FE',
      totalBorder: '0EA5E9',
      textDark: '0F172A',
      textMuted: '475569',
      worksheetSections: [
        { headBg: '3730A3', headText: 'FFFFFF', border: 'A5B4FC', softBg: 'EEF2FF' },
        { headBg: '7C3AED', headText: 'FFFFFF', border: 'C4B5FD', softBg: 'F5F3FF' },
        { headBg: '0284C7', headText: 'FFFFFF', border: '7DD3FC', softBg: 'F0F9FF' },
        { headBg: '0D9488', headText: 'FFFFFF', border: '5EEAD4', softBg: 'F0FDFA' },
      ],
    },
  },
];

const VALID_TEMPLATE_IDS = new Set<string>(DOCUMENT_EXPORT_TEMPLATES.map((t) => t.id));

export function normalizeDocumentExportTemplateId(raw: unknown): DocumentExportTemplateId {
  if (typeof raw === 'string' && VALID_TEMPLATE_IDS.has(raw)) {
    return raw as DocumentExportTemplateId;
  }
  return 'official_classic';
}

export function getDocumentExportTemplate(id?: unknown): DocumentExportTemplate {
  const normalized = normalizeDocumentExportTemplateId(id);
  return (
    DOCUMENT_EXPORT_TEMPLATES.find((t) => t.id === normalized) || DOCUMENT_EXPORT_TEMPLATES[0]
  );
}

export function isModernDocumentExportTemplate(id?: unknown): boolean {
  return getDocumentExportTemplate(id).family === 'modern';
}

export function loadSavedDocumentExportTemplate(): DocumentExportTemplateId {
  try {
    if (typeof localStorage === 'undefined') return 'official_classic';
    return normalizeDocumentExportTemplateId(
      localStorage.getItem(DOCUMENT_EXPORT_TEMPLATE_STORAGE_KEY)
    );
  } catch {
    return 'official_classic';
  }
}

export function loadLastModernExportTemplate(): DocumentExportTemplateId {
  try {
    if (typeof localStorage === 'undefined') return 'modern_colorful';
    const saved = normalizeDocumentExportTemplateId(
      localStorage.getItem(LAST_MODERN_TEMPLATE_STORAGE_KEY)
    );
    return saved === 'official_classic' ? 'modern_colorful' : saved;
  } catch {
    return 'modern_colorful';
  }
}

export function saveDocumentExportTemplate(id: DocumentExportTemplateId): void {
  const normalized = normalizeDocumentExportTemplateId(id);
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(DOCUMENT_EXPORT_TEMPLATE_STORAGE_KEY, normalized);
    if (normalized !== 'official_classic') {
      localStorage.setItem(LAST_MODERN_TEMPLATE_STORAGE_KEY, normalized);
    }
  } catch {
    // Ignore storage quota or private-mode errors gracefully
  }
}
