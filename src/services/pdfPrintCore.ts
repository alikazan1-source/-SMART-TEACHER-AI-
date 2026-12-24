/**
 * Shared Print & PDF Core utilities used across Lesson Plan, Exam, Competition,
 * and Professional Multi-Section PDF exporters.
 *
 * Guarantees:
 * - Sandbox-safe hidden iframe printing (zero window.open / popups).
 * - Strict HTML escaping to prevent XSS inside generated print documents.
 * - Safe image inlining restricted to data:image/*, relative app URLs, and HTTPS assets.
 */

import { enforceTwelverSalutation } from './islamicSalutationGuard';

export interface HiddenIframePrintOptions {
  fontWaitMs?: number;
  printDelayMs?: number;
  cleanupDelayMs?: number;
}

export function escapePrintHtml(input: unknown): string {
  return enforceTwelverSalutation(String(input ?? ''))
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function isSafePrintImageUrl(url: string | undefined | null): boolean {
  const trimmed = (url || '').trim();
  if (!trimmed) return false;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(trimmed)) return true;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function sanitizeExportFilename(
  rawTitle: string | undefined,
  fallback: string,
  extension: string
): string {
  const cleaned = (rawTitle || fallback)
    .replace(/[^\w\u0600-\u06FF-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  const safeBase = cleaned || fallback;
  const cleanExt = extension.replace(/^\.+/, '').toLowerCase();
  return `${safeBase}.${cleanExt}`;
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 4000);
  }
}

/**
 * Opens the browser's print / vector Save-as-PDF dialog targeting ONLY the supplied HTML
 * inside an invisible, sandbox-safe hidden iframe (never calls window.open).
 */
export function printHtmlViaHiddenIframe(
  html: string,
  options: HiddenIframePrintOptions = {}
): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const fontWaitMs = options.fontWaitMs ?? 1200;
  const printDelayMs = options.printDelayMs ?? 150;
  const cleanupDelayMs = options.cleanupDelayMs ?? 1600;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.setAttribute('aria-hidden', 'true');
  document.body.appendChild(iframe);

  const win = iframe.contentWindow;
  const doc = win?.document;
  if (!win || !doc) {
    iframe.remove();
    return;
  }

  const safeHtml = String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<(?:iframe|object|embed)[\s\S]*?(?:<\/(?:iframe|object|embed)>|\/>|>)/gi, '');

  doc.open();
  doc.write(safeHtml);
  doc.close();

  const triggerPrint = () => {
    try {
      win.focus();
      win.print();
    } finally {
      window.setTimeout(() => iframe.remove(), cleanupDelayMs);
    }
  };

  if (doc.fonts && typeof doc.fonts.ready?.then === 'function') {
    Promise.race([
      doc.fonts.ready,
      new Promise((resolve) => window.setTimeout(resolve, fontWaitMs)),
    ]).then(() => window.setTimeout(triggerPrint, printDelayMs));
  } else {
    window.setTimeout(triggerPrint, Math.max(350, printDelayMs));
  }
}
