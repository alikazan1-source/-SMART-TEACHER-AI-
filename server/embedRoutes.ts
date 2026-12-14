import type { Express, Response } from 'express';
import {
  aiRateLimiter,
  type AuthenticatedRequest,
  verifyFirebaseToken,
} from './authMiddleware';

/**
 * Registers authenticated interactive embed resolution routes (e.g. Wordwall oEmbed).
 */
export function registerEmbedRoutes(app: Express): void {
  // Resolve a public Wordwall numeric resource ID into its official Wordwall embed iframe URL via oEmbed
  app.post(
    '/api/embed/resolve-wordwall',
    verifyFirebaseToken,
    aiRateLimiter(60, 10 * 60 * 1000),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const rawId = typeof req.body?.resourceId === 'string' ? req.body.resourceId.trim() : '';
        if (!/^\d{1,12}$/.test(rawId)) {
          res.status(400).json({ error: 'معرّف نشاط Wordwall غير صالح.' });
          return;
        }

        const canonicalResourceUrl = `https://wordwall.net/resource/${rawId}`;
        const oembedEndpoint = `https://wordwall.net/api/oembed?url=${encodeURIComponent(canonicalResourceUrl)}&format=json`;

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 7000);
        let response: globalThis.Response;
        try {
          response = await fetch(oembedEndpoint, {
            method: 'GET',
            headers: { Accept: 'application/json' },
            signal: controller.signal,
            redirect: 'follow',
          });
        } finally {
          clearTimeout(timer);
        }

        if (!response.ok) {
          res.status(422).json({
            error:
              'تعذر قراءة رابط التضمين لهذا النشاط من Wordwall (قد يكون خاصًا). يرجى نسخ كود التضمين (</> Embed) من Wordwall ولصقه هنا مباشرة.',
          });
          return;
        }

        const payload = (await response.json()) as { html?: string; title?: string };
        const htmlSnippet = typeof payload?.html === 'string' ? payload.html : '';
        const srcMatch = htmlSnippet.match(/src\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
        const extractedSrc = (srcMatch?.[1] || srcMatch?.[2] || '').replace(/&amp;/g, '&').trim();

        let parsedEmbed: URL;
        try {
          parsedEmbed = new URL(extractedSrc);
        } catch {
          res.status(422).json({
            error: 'لم يُرجع Wordwall رابط تضمين صالحًا. يرجى نسخ كود التضمين (</> Embed) ولصقه مباشرة.',
          });
          return;
        }

        const host = parsedEmbed.hostname.toLowerCase();
        if (
          parsedEmbed.protocol !== 'https:' ||
          (host !== 'wordwall.net' && host !== 'www.wordwall.net') ||
          !parsedEmbed.pathname.startsWith('/embed/')
        ) {
          res.status(422).json({
            error: 'رابط التضمين المُعاد لا ينتمي إلى Wordwall بشكل صالح.',
          });
          return;
        }

        res.json({
          embedUrl: parsedEmbed.toString(),
          title: typeof payload.title === 'string' ? payload.title.trim().slice(0, 140) : '',
        });
      } catch (err) {
        console.error('Resolve Wordwall oEmbed error:', err);
        res.status(502).json({
          error:
            'تعذر الاتصال بخدمة Wordwall حاليًا. يمكنك نسخ كود التضمين (</> Embed) من Wordwall ولصقه مباشرة.',
        });
      }
    }
  );
}
