import type { Express, Response } from 'express';
import { z } from 'zod';
import {
  aiRateLimiter,
  type AuthenticatedRequest,
  verifyFirebaseToken,
} from './authMiddleware';
import { enforceTeacherDailyQuota } from './teacherDailyQuota';
import {
  generateDifferentiatedTracks,
  generateParentSummaryCard,
  generateVoiceLessonBlueprint,
  gradeStudentWorksheet,
} from './aiSuiteServices';

const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

const gradeWorksheetSchema = z.object({
  lessonTitle: z.string().trim().min(1).max(200),
  subject: z.string().trim().min(1).max(120),
  grade: z.string().trim().max(100).optional(),
  language: z.enum(['ar', 'en']).default('ar'),
  studentName: z.string().trim().max(100).optional(),
  rubricNotes: z.string().trim().max(1000).optional(),
  referenceQuestions: z
    .array(
      z.object({
        question: z.string().trim().min(1).max(400),
        modelAnswer: z.string().trim().max(500).default(''),
        marks: z.coerce.number().min(0.5).max(50).optional(),
      })
    )
    .max(15)
    .default([]),
  images: z
    .array(
      z.object({
        mimeType: z.string().refine((m) => ALLOWED_IMAGE_MIMES.has(m.toLowerCase()), {
          message: 'نوع الصورة غير مدعوم للتصحيح.',
        }),
        base64: z.string().min(64).max(7_000_000),
      })
    )
    .min(1)
    .max(4),
});

const differentiateLessonSchema = z.object({
  title: z.string().trim().min(1).max(200),
  subject: z.string().trim().min(1).max(120),
  grade: z.string().trim().max(100).optional(),
  language: z.enum(['ar', 'en']).default('ar'),
  summary: z.string().trim().max(5000).default(''),
  objectives: z.array(z.string().trim().max(300)).max(12).default([]),
  keyConcepts: z.array(z.string().trim().max(180)).max(16).default([]),
});

const parentSummarySchema = z.object({
  title: z.string().trim().min(1).max(200),
  subject: z.string().trim().min(1).max(120),
  grade: z.string().trim().max(100).optional(),
  teacherName: z.string().trim().max(120).optional(),
  schoolName: z.string().trim().max(160).optional(),
  language: z.enum(['ar', 'en']).default('ar'),
  summary: z.string().trim().max(4000).default(''),
  objectives: z.array(z.string().trim().max(300)).max(10).default([]),
  homework: z.string().trim().max(600).optional(),
});

const voiceToLessonSchema = z.object({
  transcript: z.string().trim().min(10).max(6000),
  language: z.enum(['ar', 'en']).default('ar'),
  preferredSubject: z.string().trim().max(120).optional(),
  preferredGrade: z.string().trim().max(100).optional(),
});

export function registerAiSuiteRoutes(
  app: Express,
  deps: {
    formatAiError: (err: unknown, fallbackArabic: string) => { status: number; message: string };
  }
): void {
  // 1. AI Vision Worksheet & Quiz Grader
  app.post(
    '/api/ai/grade-worksheet',
    verifyFirebaseToken,
    aiRateLimiter(30, 10 * 60 * 1000),
    enforceTeacherDailyQuota('ai_op'),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const parsed = gradeWorksheetSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({
            error: 'يرجى رفع صورة واضحة واحدة على الأقل (حتى 4 صور) وتحديد بيانات الدرس للتصحيح.',
          });
          return;
        }
        const result = await gradeStudentWorksheet(parsed.data);
        res.json(result);
      } catch (err) {
        const mapped = deps.formatAiError(
          err,
          'تعذّر تصحيح ورقة العمل المصوّرة حالياً. يرجى المحاولة مجدداً.'
        );
        res.status(mapped.status).json({ error: mapped.message });
      }
    }
  );

  // 2. 3-Tier Pedagogical Differentiation & Accessibility Adapter
  app.post(
    '/api/ai/differentiate-lesson',
    verifyFirebaseToken,
    aiRateLimiter(35, 10 * 60 * 1000),
    enforceTeacherDailyQuota('ai_op'),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const parsed = differentiateLessonSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'بيانات الدرس غير مكتملة لتوليد مسارات التمايز التربوي.' });
          return;
        }
        const result = await generateDifferentiatedTracks(parsed.data);
        res.json(result);
      } catch (err) {
        const mapped = deps.formatAiError(
          err,
          'تعذّر توليد مسارات التمايز التربوي حالياً.'
        );
        res.status(mapped.status).json({ error: mapped.message });
      }
    }
  );

  // 3. Parent Weekly Summary Card Generator
  app.post(
    '/api/ai/parent-summary',
    verifyFirebaseToken,
    aiRateLimiter(40, 10 * 60 * 1000),
    enforceTeacherDailyQuota('ai_op'),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const parsed = parentSummarySchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'بيانات الدرس غير مكتملة لتوليد بطاقة وليّ الأمر.' });
          return;
        }
        const result = await generateParentSummaryCard(parsed.data);
        res.json(result);
      } catch (err) {
        const mapped = deps.formatAiError(
          err,
          'تعذّر توليد بطاقة ملخّص وليّ الأمر حالياً.'
        );
        res.status(mapped.status).json({ error: mapped.message });
      }
    }
  );

  // 4. Voice-to-Lesson Quick Prep Blueprint
  app.post(
    '/api/ai/voice-to-lesson',
    verifyFirebaseToken,
    aiRateLimiter(40, 10 * 60 * 1000),
    enforceTeacherDailyQuota('ai_op'),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const parsed = voiceToLessonSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({
            error: 'يرجى إملاء أو كتابة فكرة الدرس (10 أحرف على الأقل) لبناء مسودة التحضير.',
          });
          return;
        }
        const result = await generateVoiceLessonBlueprint(parsed.data);
        res.json(result);
      } catch (err) {
        const mapped = deps.formatAiError(
          err,
          'تعذّر تحويل الإملاء الصوتي إلى مسودة درس حالياً.'
        );
        res.status(mapped.status).json({ error: mapped.message });
      }
    }
  );
}
