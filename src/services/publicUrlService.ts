const CUSTOM_PUBLIC_URL_KEY = 'smart_teacher_custom_public_url_v1';

/**
 * Checks whether a URL points to a private/non-shareable host
 * (e.g. AI Studio console, private ais-dev preview, or localhost).
 */
export function isPrivateNonShareableUrl(url: string): boolean {
  const trimmed = (url || '').trim();
  if (!trimmed) return false;
  return (
    /^https?:\/\/([a-z0-9-]+\.)?aistudio\.google\.com(\/|$)/i.test(trimmed) ||
    /^https?:\/\/ais-dev-/i.test(trimmed) ||
    /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(trimmed)
  );
}

/**
 * Converts a private AI Studio developer preview URL (`https://ais-dev-...`)
 * into its corresponding public Shared App URL (`https://ais-pre-...`).
 */
export function repairShareableUrl(url: string): string {
  const trimmed = (url || '').trim();
  if (!trimmed) return '';
  return trimmed.replace(/^(https?:\/\/)ais-dev-/i, '$1ais-pre-');
}

/**
 * Normalizes a base URL/origin (removes trailing slashes, converts ais-dev -> ais-pre).
 */
export function normalizePublicOrigin(raw: string): string {
  const repaired = repairShareableUrl(raw);
  if (!repaired) return '';
  try {
    const parsed = new URL(repaired);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return '';
    }
    return parsed.origin;
  } catch {
    return '';
  }
}

export function isRunningOnPrivateDevPreview(): boolean {
  if (typeof window === 'undefined') return false;
  return /^https?:\/\/ais-dev-/i.test(window.location.origin || '');
}

export function loadCustomPublicAppUrl(): string {
  if (typeof window === 'undefined') return '';
  try {
    const saved = (window.localStorage.getItem(CUSTOM_PUBLIC_URL_KEY) || '').trim();
    if (!saved || isPrivateNonShareableUrl(saved)) return '';
    return normalizePublicOrigin(saved);
  } catch {
    return '';
  }
}

export const PUBLIC_URL_UPDATED_EVENT = 'smartteacher:public-url-updated';

export function saveCustomPublicAppUrl(url: string, options?: { silent?: boolean }): void {
  if (typeof window === 'undefined') return;
  try {
    const trimmed = (url || '').trim();
    if (!trimmed) {
      window.localStorage.removeItem(CUSTOM_PUBLIC_URL_KEY);
      if (!options?.silent) {
        window.dispatchEvent(new CustomEvent(PUBLIC_URL_UPDATED_EVENT, { detail: { url: '' } }));
      }
      return;
    }
    const normalized = normalizePublicOrigin(trimmed);
    if (!normalized || isPrivateNonShareableUrl(normalized)) return;
    window.localStorage.setItem(CUSTOM_PUBLIC_URL_KEY, normalized);
    if (!options?.silent) {
      window.dispatchEvent(new CustomEvent(PUBLIC_URL_UPDATED_EVENT, { detail: { url: normalized } }));
    }
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Resolves the public, shareable origin for colleague invites, WhatsApp messages,
 * and student QR links.
 *
 * Crucially, when the app owner works inside AI Studio preview (`ais-dev-...`),
 * this automatically maps the origin to the public Shared App URL (`ais-pre-...`)
 * so colleagues and students never hit Google's 403 access error.
 */
export function resolvePublicAppOrigin(preferredOrigin?: string): string {
  const pref = (preferredOrigin || '').trim();
  if (pref && !/^https?:\/\/([a-z0-9-]+\.)?aistudio\.google\.com(\/|$)/i.test(pref)) {
    return normalizePublicOrigin(pref);
  }

  const savedCustom = loadCustomPublicAppUrl();
  if (savedCustom) return savedCustom;

  const envUrl =
    typeof import.meta !== 'undefined' &&
    (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_PUBLIC_APP_URL;
  if (envUrl && envUrl.trim()) {
    return normalizePublicOrigin(envUrl);
  }

  if (typeof window !== 'undefined' && window.location?.origin) {
    return normalizePublicOrigin(window.location.origin);
  }

  return '';
}

export function buildPublicShareUrl(pathAndQuery: string, preferredOrigin?: string): string {
  const origin = resolvePublicAppOrigin(preferredOrigin);
  const cleanPath = pathAndQuery.startsWith('/') ? pathAndQuery : `/${pathAndQuery}`;
  return `${origin}${cleanPath}`;
}
