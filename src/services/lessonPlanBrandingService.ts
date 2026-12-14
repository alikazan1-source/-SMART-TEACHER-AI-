import {
  loadSavedDocumentExportTemplate,
  normalizeDocumentExportTemplateId,
  saveDocumentExportTemplate,
  type DocumentExportTemplateId,
} from './documentExportTemplates';

export type LessonPrintTheme = 'branded' | 'ink_saver';
export type PrintHeaderAlignment = 'split' | 'center' | 'start';
export type PrintFooterAlignment = 'split' | 'center';
export type PrintPageMarginPreset = 'compact' | 'standard' | 'wide';

export interface LessonPlanBrandingConfig {
  showCustomHeader: boolean;
  showCustomFooter: boolean;
  schoolName: string;
  departmentName: string;
  academicYear: string;
  headerTagline: string;
  footerText: string;
  showSchoolLogo: boolean;
  customLogoDataUrl?: string;
  showPageNumbers: boolean;
  printTheme: LessonPrintTheme;
  brandColor: string;
  exportTemplate: DocumentExportTemplateId;
  headerAlignment?: PrintHeaderAlignment;
  showDateInHeader?: boolean;
  footerAlignment?: PrintFooterAlignment;
  showTeacherInFooter?: boolean;
  showPrintDateInFooter?: boolean;
  marginPreset?: PrintPageMarginPreset;
}

export const LESSON_PRINT_BRANDING_STORAGE_KEY = 'smart_teacher_print_branding_v1';

export const BRANDING_COLOR_PRESETS: Array<{ hex: string; labelAr: string; labelEn: string }> = [
  { hex: '#0B1F3A', labelAr: 'كحلي أكاديمي', labelEn: 'Academic Navy' },
  { hex: '#0B3B2E', labelAr: 'زمردي تربوي', labelEn: 'Heritage Emerald' },
  { hex: '#4A1220', labelAr: 'عنابي كلاسيكي', labelEn: 'Classic Burgundy' },
  { hex: '#1E1B4B', labelAr: 'نيلي رسمي', labelEn: 'Formal Indigo' },
  { hex: '#1E293B', labelAr: 'رمادي داكن', labelEn: 'Charcoal Slate' },
];

export const DEFAULT_LESSON_PRINT_BRANDING: LessonPlanBrandingConfig = {
  showCustomHeader: true,
  showCustomFooter: true,
  schoolName: '',
  departmentName: '',
  academicYear: '',
  headerTagline: '',
  footerText: '',
  showSchoolLogo: true,
  customLogoDataUrl: undefined,
  showPageNumbers: true,
  printTheme: 'branded',
  brandColor: '#0B1F3A',
  exportTemplate: 'official_classic',
  headerAlignment: 'split',
  showDateInHeader: true,
  footerAlignment: 'split',
  showTeacherInFooter: false,
  showPrintDateInFooter: false,
  marginPreset: 'standard',
};

function sanitizeHexColor(hex: unknown): string {
  if (typeof hex === 'string' && /^#[0-9A-Fa-f]{6}$/.test(hex.trim())) {
    return hex.trim();
  }
  return DEFAULT_LESSON_PRINT_BRANDING.brandColor;
}

function sanitizeSafeLogoUrl(url: unknown): string | undefined {
  if (typeof url !== 'string') return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(trimmed) && trimmed.length <= 260_000) {
    return trimmed;
  }
  if (/^(https:\/\/|\/assets\/)/i.test(trimmed) && trimmed.length <= 600) {
    return trimmed;
  }
  return undefined;
}

export function normalizeLessonPrintBranding(
  raw: Partial<LessonPlanBrandingConfig> | null | undefined
): LessonPlanBrandingConfig {
  if (!raw || typeof raw !== 'object') {
    return {
      ...DEFAULT_LESSON_PRINT_BRANDING,
      exportTemplate: loadSavedDocumentExportTemplate(),
    };
  }
  const headerAlignment: PrintHeaderAlignment =
    raw.headerAlignment === 'center' || raw.headerAlignment === 'start'
      ? raw.headerAlignment
      : 'split';
  const footerAlignment: PrintFooterAlignment =
    raw.footerAlignment === 'center' ? 'center' : 'split';
  const marginPreset: PrintPageMarginPreset =
    raw.marginPreset === 'compact' || raw.marginPreset === 'wide'
      ? raw.marginPreset
      : 'standard';

  return {
    showCustomHeader: raw.showCustomHeader !== false,
    showCustomFooter: raw.showCustomFooter !== false,
    schoolName: typeof raw.schoolName === 'string' ? raw.schoolName.slice(0, 110) : '',
    departmentName: typeof raw.departmentName === 'string' ? raw.departmentName.slice(0, 110) : '',
    academicYear: typeof raw.academicYear === 'string' ? raw.academicYear.slice(0, 40) : '',
    headerTagline: typeof raw.headerTagline === 'string' ? raw.headerTagline.slice(0, 140) : '',
    footerText: typeof raw.footerText === 'string' ? raw.footerText.slice(0, 160) : '',
    showSchoolLogo: raw.showSchoolLogo !== false,
    customLogoDataUrl: sanitizeSafeLogoUrl(raw.customLogoDataUrl),
    showPageNumbers: raw.showPageNumbers !== false,
    printTheme: raw.printTheme === 'ink_saver' ? 'ink_saver' : 'branded',
    brandColor: sanitizeHexColor(raw.brandColor),
    exportTemplate:
      raw.exportTemplate !== undefined
        ? normalizeDocumentExportTemplateId(raw.exportTemplate)
        : loadSavedDocumentExportTemplate(),
    headerAlignment,
    showDateInHeader: raw.showDateInHeader !== false,
    footerAlignment,
    showTeacherInFooter: raw.showTeacherInFooter === true,
    showPrintDateInFooter: raw.showPrintDateInFooter === true,
    marginPreset,
  };
}

export function loadLessonPrintBranding(fallbackSchoolName?: string): LessonPlanBrandingConfig {
  const savedGlobalTemplate = loadSavedDocumentExportTemplate();
  try {
    const raw = localStorage.getItem(LESSON_PRINT_BRANDING_STORAGE_KEY);
    if (!raw) {
      return {
        ...DEFAULT_LESSON_PRINT_BRANDING,
        schoolName: (fallbackSchoolName || '').slice(0, 110),
        exportTemplate: savedGlobalTemplate,
      };
    }
    const parsed = JSON.parse(raw) as Partial<LessonPlanBrandingConfig>;
    const normalized = normalizeLessonPrintBranding({
      ...parsed,
      exportTemplate: savedGlobalTemplate,
    });
    if (!normalized.schoolName && fallbackSchoolName) {
      normalized.schoolName = fallbackSchoolName.slice(0, 110);
    }
    return normalized;
  } catch {
    return {
      ...DEFAULT_LESSON_PRINT_BRANDING,
      schoolName: (fallbackSchoolName || '').slice(0, 110),
      exportTemplate: savedGlobalTemplate,
    };
  }
}

export function saveLessonPrintBranding(config: LessonPlanBrandingConfig): void {
  const normalized = normalizeLessonPrintBranding(config);
  saveDocumentExportTemplate(normalized.exportTemplate);
  try {
    localStorage.setItem(LESSON_PRINT_BRANDING_STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // Ignore restricted/quota storage errors gracefully
  }
}
