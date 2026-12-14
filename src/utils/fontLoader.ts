// On-demand Google Fonts loader for optional Arabic typography presets.
// Only loads from a strict hardcoded allowlist of official Google Fonts stylesheets.

const OPTIONAL_FONT_STYLESHEETS: Readonly<Record<string, string>> = {
  Almarai: 'https://fonts.googleapis.com/css2?family=Almarai:wght@400;700;800&display=swap',
  Amiri: 'https://fonts.googleapis.com/css2?family=Amiri:wght@400;700&display=swap',
  'Noto Kufi Arabic':
    'https://fonts.googleapis.com/css2?family=Noto+Kufi+Arabic:wght@400;500;600;700;800&display=swap',
  'Noto Naskh Arabic':
    'https://fonts.googleapis.com/css2?family=Noto+Naskh+Arabic:wght@400;500;600;700&display=swap',
  'Readex Pro':
    'https://fonts.googleapis.com/css2?family=Readex+Pro:wght@400;500;600;700&display=swap',
};

const loadedFamilies = new Set<string>();

function injectGoogleFontLink(family: string, href: string): void {
  if (typeof document === 'undefined' || loadedFamilies.has(family)) return;
  const linkId = `st-font-${family.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  if (document.getElementById(linkId)) {
    loadedFamilies.add(family);
    return;
  }
  const link = document.createElement('link');
  link.id = linkId;
  link.rel = 'stylesheet';
  link.href = href;
  link.crossOrigin = 'anonymous';
  document.head.appendChild(link);
  loadedFamilies.add(family);
}

/**
 * Inspects a CSS font-family stack or single font name and loads any optional
 * Google Fonts families referenced by it on demand.
 */
export function ensureFontLoaded(fontStackOrName: string | undefined | null): void {
  if (!fontStackOrName || typeof document === 'undefined') return;
  const lower = fontStackOrName.toLowerCase();
  for (const [family, href] of Object.entries(OPTIONAL_FONT_STYLESHEETS)) {
    if (lower.includes(family.toLowerCase())) {
      injectGoogleFontLink(family, href);
    }
  }
}

/**
 * Loads all optional font presets when the user opens the font picker in Account Settings
 * so every specimen preview renders with its authentic script.
 */
export function ensureAllOptionalFontsLoaded(): void {
  if (typeof document === 'undefined') return;
  for (const [family, href] of Object.entries(OPTIONAL_FONT_STYLESHEETS)) {
    injectGoogleFontLink(family, href);
  }
}
