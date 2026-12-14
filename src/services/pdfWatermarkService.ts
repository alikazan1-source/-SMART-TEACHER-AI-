import type { AppLanguage } from '../types/lesson';

export type PdfWatermarkSource = 'school' | 'teacher' | 'both';
export type PdfWatermarkStrength = 'subtle' | 'medium' | 'bold';

export interface PdfWatermarkConfig {
  enabled: boolean;
  source: PdfWatermarkSource;
  strength?: PdfWatermarkStrength;
  customText?: string;
}

export const DEFAULT_PDF_WATERMARK_CONFIG: PdfWatermarkConfig = {
  enabled: false,
  source: 'school',
  strength: 'subtle',
  customText: '',
};

const WATERMARK_STORAGE_KEY = 'smart_teacher_pdf_watermark_v1';

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function loadSavedPdfWatermarkConfig(): PdfWatermarkConfig {
  try {
    const raw = window.localStorage.getItem(WATERMARK_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PDF_WATERMARK_CONFIG };
    const parsed = JSON.parse(raw) as Partial<PdfWatermarkConfig>;
    const source: PdfWatermarkSource =
      parsed.source === 'teacher' || parsed.source === 'both' || parsed.source === 'school'
        ? parsed.source
        : 'school';
    const strength: PdfWatermarkStrength =
      parsed.strength === 'medium' || parsed.strength === 'bold' || parsed.strength === 'subtle'
        ? parsed.strength
        : 'subtle';
    return {
      enabled: Boolean(parsed.enabled),
      source,
      strength,
      customText: typeof parsed.customText === 'string' ? parsed.customText.slice(0, 90) : '',
    };
  } catch {
    return { ...DEFAULT_PDF_WATERMARK_CONFIG };
  }
}

export function savePdfWatermarkConfig(config: PdfWatermarkConfig): void {
  try {
    const sanitized: PdfWatermarkConfig = {
      enabled: Boolean(config.enabled),
      source: config.source,
      strength: config.strength || 'subtle',
      customText: (config.customText || '').slice(0, 90),
    };
    window.localStorage.setItem(WATERMARK_STORAGE_KEY, JSON.stringify(sanitized));
  } catch {
    // Ignore storage quota errors
  }
}

export function resolvePdfWatermarkText(
  config: PdfWatermarkConfig | undefined,
  context: {
    schoolName?: string;
    teacherName?: string;
    lang: AppLanguage;
  }
): string {
  if (!config?.enabled) return '';

  const custom = (config.customText || '').trim();
  if (custom) return custom;

  const school = (context.schoolName || '').trim();
  const teacher = (context.teacherName || '').trim();

  if (config.source === 'school') {
    return school || teacher || (context.lang === 'ar' ? 'المعلّم الذكي' : 'Smart Teacher');
  }
  if (config.source === 'teacher') {
    return teacher || school || (context.lang === 'ar' ? 'المعلّم الذكي' : 'Smart Teacher');
  }
  // 'both'
  const joined = [school, teacher].filter(Boolean).join(' · ');
  return joined || (context.lang === 'ar' ? 'المعلّم الذكي' : 'Smart Teacher');
}

export function getWatermarkOpacityValue(strength?: PdfWatermarkStrength): number {
  if (strength === 'bold') return 0.14;
  if (strength === 'medium') return 0.095;
  return 0.06;
}

export function getPdfWatermarkStyles(lang: AppLanguage): string {
  const isRtl = lang === 'ar';
  const fontStack = isRtl
    ? "'Cairo', 'Tajawal', 'Segoe UI', Tahoma, Arial, sans-serif"
    : "'Plus Jakarta Sans', 'Segoe UI', Arial, sans-serif";

  return `
    .pdf-wm-layer {
      position: absolute;
      inset: 0;
      z-index: 15;
      pointer-events: none;
      user-select: none;
      overflow: hidden;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 135px;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .pdf-wm-layer.pdf-wm-fixed {
      position: fixed;
    }
    .pdf-wm-stamp {
      font-family: ${fontStack};
      font-weight: 800;
      font-size: 38px;
      line-height: 1.25;
      letter-spacing: ${isRtl ? '0' : '0.06em'};
      color: #0B1F3A;
      text-align: center;
      white-space: nowrap;
      max-width: 92%;
      overflow: hidden;
      text-overflow: ellipsis;
      transform: rotate(-30deg);
      padding: 6px 24px;
    }
    .pdf-wm-stamp-secondary {
      font-size: 26px;
      font-weight: 700;
      opacity: 0.72;
    }
  `;
}

export function buildPdfWatermarkOverlayHtml(
  text: string,
  options?: {
    strength?: PdfWatermarkStrength;
    fixedForPrint?: boolean;
  }
): string {
  const trimmed = (text || '').trim();
  if (!trimmed) return '';

  const opacity = getWatermarkOpacityValue(options?.strength);
  const fixedClass = options?.fixedForPrint ? ' pdf-wm-fixed' : '';
  const safeText = escapeHtml(trimmed);

  // Scale font smoothly for long school + teacher names
  const primaryFontSize = trimmed.length > 42 ? 26 : trimmed.length > 28 ? 32 : 40;
  const secondaryFontSize = Math.max(18, Math.round(primaryFontSize * 0.68));

  return `
    <div class="pdf-wm-layer${fixedClass}" aria-hidden="true" style="opacity:${opacity};">
      <div class="pdf-wm-stamp pdf-wm-stamp-secondary" style="font-size:${secondaryFontSize}px;">${safeText}</div>
      <div class="pdf-wm-stamp" style="font-size:${primaryFontSize}px;">${safeText}</div>
      <div class="pdf-wm-stamp pdf-wm-stamp-secondary" style="font-size:${secondaryFontSize}px;">${safeText}</div>
    </div>
  `;
}
