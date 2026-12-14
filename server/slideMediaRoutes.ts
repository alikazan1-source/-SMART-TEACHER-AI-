import type { Express, Response } from 'express';
import { z } from 'zod';
import {
  aiRateLimiter,
  type AuthenticatedRequest,
  verifyFirebaseToken,
} from './authMiddleware';
import {
  autoEnrichCardsWithRealisticPhotos,
  autoEnrichSlidesWithExternalMedia,
  searchExternalIcons,
  searchExternalPhotos,
  suggestRealisticPhotosForSlide,
} from './slideMediaService';
import type { PresentationSlide } from '../src/types/lesson';

const searchIconsSchema = z.object({
  query: z.string().trim().min(1).max(200),
  subject: z.string().trim().max(120).optional().default(''),
  limit: z.coerce.number().int().min(4).max(28).optional().default(18),
});

const searchImagesSchema = z.object({
  query: z.string().trim().min(1).max(240),
  subject: z.string().trim().max(120).optional().default(''),
  fallbackTopic: z.string().trim().max(200).optional().default(''),
  limit: z.coerce.number().int().min(3).max(24).optional().default(12),
});

const suggestSlidePhotosSchema = z.object({
  slideTitle: z.string().trim().min(1).max(260),
  slideSubtitle: z.string().trim().max(260).optional().default(''),
  bullets: z.array(z.string().max(400)).max(10).optional().default([]),
  sacredCitation: z.string().trim().max(400).optional().default(''),
  lessonTitle: z.string().trim().max(240).optional().default(''),
  subject: z.string().trim().max(120).optional().default(''),
  grade: z.string().trim().max(80).optional().default(''),
  excludeQueries: z.array(z.string().max(120)).max(12).optional().default([]),
  language: z.enum(['ar', 'en']).optional().default('ar'),
});

const autoEnrichDeckSchema = z.object({
  lessonTitle: z.string().trim().min(1).max(220),
  subject: z.string().trim().max(120).optional().default(''),
  overwriteExisting: z.boolean().optional().default(true),
  slides: z
    .array(
      z
        .object({
          id: z.string().min(1).max(120),
          title: z.string().max(260).default(''),
          layout: z.string().max(40).default('content'),
        })
        .passthrough()
    )
    .min(1)
    .max(40),
});

const enrichCardsSchema = z.object({
  lessonTitle: z.string().trim().min(1).max(220),
  subject: z.string().trim().max(120).optional().default(''),
  skipCardIds: z.array(z.string().max(120)).max(40).optional().default([]),
  existingUrls: z.array(z.string().max(600)).max(40).optional().default([]),
  cards: z
    .array(
      z.object({
        id: z.string().min(1).max(120),
        term: z.string().trim().min(1).max(240),
        definition: z.string().trim().max(500).optional().default(''),
        category: z.string().trim().max(60).optional(),
      })
    )
    .min(1)
    .max(24),
});

export function registerSlideMediaRoutes(app: Express): void {
  // 1. Search external vector icons from Iconify (200,000+ open-source icons)
  app.post(
    '/api/media/search-icons',
    verifyFirebaseToken,
    aiRateLimiter(80, 10 * 60 * 1000),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const parsed = searchIconsSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'يرجى إدخال كلمة بحث صالحة للأيقونات الخارجية.' });
          return;
        }
        const result = await searchExternalIcons(parsed.data);
        res.json(result);
      } catch (err) {
        console.error('External icons search error:', err);
        res.status(502).json({ error: 'تعذر جلب الأيقونات الخارجية حاليًا. يرجى المحاولة بعد لحظات.' });
      }
    }
  );

  // 2. Search external real open-license photos matched to the slide/lesson title
  app.post(
    '/api/media/search-images',
    verifyFirebaseToken,
    aiRateLimiter(80, 10 * 60 * 1000),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const parsed = searchImagesSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'يرجى إدخال عنوان أو كلمة بحث صالحة للصور.' });
          return;
        }
        const result = await searchExternalPhotos(parsed.data);
        res.json(result);
      } catch (err) {
        console.error('External images search error:', err);
        res.status(502).json({ error: 'تعذر جلب الصور الخارجية حاليًا. يرجى المحاولة بعد لحظات.' });
      }
    }
  );

  // 3. Auto-enrich every slide in a presentation deck with topic-matched external icons & real photos
  app.post(
    '/api/media/auto-enrich-deck',
    verifyFirebaseToken,
    aiRateLimiter(25, 10 * 60 * 1000),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const parsed = autoEnrichDeckSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'بيانات شرائح العرض التقديمي غير صالحة.' });
          return;
        }
        const result = await autoEnrichSlidesWithExternalMedia({
          slides: parsed.data.slides as unknown as PresentationSlide[],
          lessonTitle: parsed.data.lessonTitle,
          subject: parsed.data.subject,
          overwriteExisting: parsed.data.overwriteExisting,
        });
        res.json(result);
      } catch (err) {
        console.error('Auto-enrich deck media error:', err);
        res.status(502).json({ error: 'تعذر تحديث صور وأيقونات العرض التقديمي من المصادر الخارجية.' });
      }
    }
  );

  // 4. AI-curated realistic photo suggestions matched directly to a slide's title AND lesson paragraphs
  app.post(
    '/api/media/suggest-slide-photos',
    verifyFirebaseToken,
    aiRateLimiter(45, 10 * 60 * 1000),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const parsed = suggestSlidePhotosSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'بيانات الشريحة غير مكتملة لاقتراح صور واقعية مناسبة.' });
          return;
        }
        const result = await suggestRealisticPhotosForSlide(parsed.data);
        res.json(result);
      } catch (err) {
        console.error('Suggest slide photos error:', err);
        res.status(502).json({ error: 'تعذر اقتراح صور واقعية لهذه الشريحة حاليًا. يرجى المحاولة مجددًا.' });
      }
    }
  );

  // 5. Auto-enrich educational flashcards with screened realistic photos tailored to Twelver Shia & school curricula
  app.post(
    '/api/media/enrich-cards',
    verifyFirebaseToken,
    aiRateLimiter(30, 10 * 60 * 1000),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const parsed = enrichCardsSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'بيانات البطاقات غير مكتملة لاقتراح صور واقعية.' });
          return;
        }
        const result = await autoEnrichCardsWithRealisticPhotos(parsed.data);
        res.json(result);
      } catch (err) {
        console.error('Auto-enrich cards media error:', err);
        res.status(502).json({ error: 'تعذر مطابقة صور واقعية للبطاقات حاليًا. يرجى المحاولة مجددًا.' });
      }
    }
  );
}
