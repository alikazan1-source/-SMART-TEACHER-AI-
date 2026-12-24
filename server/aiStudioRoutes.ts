import type { Express, Response } from 'express';
import { z } from 'zod';
import {
  aiRateLimiter,
  type AuthenticatedRequest,
  verifyFirebaseToken,
} from './authMiddleware';
import { enforceTeacherDailyQuota } from './teacherDailyQuota';
import {
  analyzeLessonEngagementBoost,
  askLessonKnowledgeAssistant,
  generateCustomSlideVisual,
  generateDeckSlideVisualsFromPrompts,
  generateEducationalGame,
  generateEducationalReelScript,
  generateElectronicCompetition,
  generateLessonAudioBriefing,
  generateLessonExecutiveSummary,
  generateOfficialPresentationDeck,
  generateReelSceneVoiceover,
  regenerateSingleElement,
  simulateClassroomRoleplayTurn,
} from './geminiService';
import type { NewProjectFormInput, SourceAnalysis } from '../src/types/lesson';

const clampedOptionalString = (max: number) =>
  z
    .string()
    .optional()
    .transform((v) => (typeof v === 'string' ? v.trim().slice(0, max) : undefined));

const regenerateItemSchema = z.object({
  elementType: z.enum(['slide', 'objective', 'activity', 'question', 'warmup', 'prep_row']),
  currentItem: z.unknown(),
  instruction: z.string().max(1000).default(''),
  lessonContext: z.object({
    title: z.string().min(1).max(200),
    subject: z.string().min(1).max(120),
    grade: z.string().max(100).default(''),
    language: z.enum(['ar', 'en']).default('ar'),
    summary: z.string().max(3000).optional(),
  }),
});

const generateCompetitionSchema = z.object({
  title: z.string().trim().min(1).max(200),
  subject: z.string().trim().min(1).max(120),
  stage: clampedOptionalString(100),
  grade: clampedOptionalString(100),
  language: z.enum(['ar', 'en']).default('ar'),
  studentLevel: clampedOptionalString(80),
  format: z.enum(['quiz_arena', 'jeopardy_grid', 'million_ladder', 'team_relay']).default('quiz_arena'),
  playMode: z.enum(['teams', 'individual']).default('teams'),
  questionCount: z.coerce.number().min(4).max(16).default(8),
  selectedTypes: z
    .array(
      z.enum([
        'single_choice',
        'multi_select',
        'true_false_justify',
        'case_scenario',
        'sequencing',
        'matching',
        'categorization',
      ])
    )
    .min(1)
    .max(7),
  assessmentFocus: z.enum(['diagnostic', 'formative', 'summative', 'enrichment', 'balanced']).default('balanced'),
  bloomLevels: z
    .array(z.enum(['remember', 'understand', 'apply', 'analyze', 'evaluate', 'create']))
    .min(1)
    .max(6)
    .optional(),
  defaultTimePerQuestion: z.coerce.number().min(10).max(180).default(30),
  enableSpeedBonus: z.boolean().default(true),
  enableLifelines: z.boolean().default(true),
  teamNames: z.array(z.string().trim().max(40)).max(4).default([]),
  lessonSummary: z.string().max(8000).default(''),
  objectives: z.array(z.string().max(300)).max(15).default([]),
  keyConcepts: z.array(z.string().max(250)).max(20).default([]),
  customInstruction: clampedOptionalString(600),
  enforceShariaStandards: z.boolean().default(true),
  hideReferenceDocuments: z.boolean().default(true),
});

const generateGameSchema = z.object({
  title: z.string().trim().min(1).max(200),
  subject: z.string().trim().min(1).max(120),
  stage: clampedOptionalString(100),
  grade: clampedOptionalString(100),
  language: z.enum(['ar', 'en']).default('ar'),
  ageGroup: z.enum(['early_primary', 'upper_primary', 'middle_school', 'high_school_hawza']).default('upper_primary'),
  difficulty: z.enum(['easy', 'medium', 'hard']).default('medium'),
  gameType: z
    .enum(['memory_match', 'concept_sort', 'treasure_path', 'word_builder', 'mini_millionaire'])
    .default('memory_match'),
  itemCount: z.coerce.number().min(4).max(10).default(6),
  enableTimer: z.boolean().default(true),
  timePerTurnSeconds: z.coerce.number().min(10).max(180).default(30),
  enableLives: z.boolean().default(true),
  enableHints: z.boolean().default(true),
  lessonSummary: z.string().max(8000).default(''),
  objectives: z.array(z.string().max(300)).max(15).default([]),
  keyConcepts: z.array(z.string().max(250)).max(20).default([]),
  customInstruction: clampedOptionalString(600),
});

const generateReelSchema = z.object({
  title: z.string().trim().min(1).max(200),
  subject: z.string().trim().min(1).max(120),
  stage: clampedOptionalString(100),
  grade: clampedOptionalString(100),
  language: z.enum(['ar', 'en']).default('ar'),
  tone: z.enum(['storytelling', 'inspiring', 'summary', 'question_hook']).default('storytelling'),
  visualTheme: z
    .enum(['royal_navy', 'emerald_heritage', 'warm_parchment', 'midnight_gold', 'ocean_teal', 'burgundy_academic'])
    .default('royal_navy'),
  voiceName: z.enum(['Kore', 'Charon', 'Zephyr', 'Puck', 'Fenrir']).default('Kore'),
  sceneCount: z.coerce.number().min(4).max(7).default(4),
  lessonSummary: z.string().max(8000).default(''),
  objectives: z.array(z.string().max(300)).max(15).default([]),
  keyConcepts: z.array(z.string().max(250)).max(20).default([]),
  lessonStages: z
    .array(
      z.object({
        title: z.string().max(150),
        summary: z.string().max(600),
      })
    )
    .max(8)
    .default([]),
  customInstruction: clampedOptionalString(500),
});

const generateReelAudioSchema = z.object({
  text: z.string().trim().min(2).max(3600),
  voiceName: z.enum(['Kore', 'Charon', 'Zephyr', 'Puck', 'Fenrir']).default('Kore'),
  tone: z.enum(['storytelling', 'inspiring', 'summary', 'question_hook']).default('storytelling'),
  language: z.enum(['ar', 'en']).default('ar'),
});

const generateLessonAudioSchema = z.object({
  text: z.string().trim().min(10).max(6500),
  mode: z.enum(['prep_plan', 'lesson_summary']).default('prep_plan'),
  voiceName: z.enum(['Kore', 'Charon', 'Zephyr', 'Puck', 'Fenrir']).default('Kore'),
  language: z.enum(['ar', 'en']).default('ar'),
});

const generateExecutiveSummarySchema = z.object({
  title: z.string().trim().min(1).max(200),
  subject: z.string().trim().min(1).max(120),
  grade: clampedOptionalString(100),
  durationMinutes: z.coerce.number().int().min(10).max(240).optional(),
  language: z.enum(['ar', 'en']).default('ar'),
  summary: clampedOptionalString(2000),
  objectives: z.array(z.string().max(400)).max(10).default([]),
  mainIdeas: z.array(z.string().max(400)).max(10).default([]),
  concepts: z.array(z.string().max(300)).max(12).default([]),
  quotes: z.array(z.string().max(500)).max(6).default([]),
});

const analyzeEngagementSchema = z.object({
  title: z.string().trim().min(1).max(200),
  subject: z.string().trim().min(1).max(120),
  grade: clampedOptionalString(100),
  durationMinutes: z.coerce.number().int().min(10).max(240).default(40),
  language: z.enum(['ar', 'en']).default('ar'),
  currentScore: z.coerce.number().min(0).max(100).default(65),
  summary: clampedOptionalString(1500),
  activitiesSummary: z.array(z.string().max(300)).max(15).default([]),
  weakDimensions: z.array(z.string().max(120)).max(8).default([]),
});

const classroomRoleplaySchema = z.object({
  lessonTitle: z.string().trim().min(1).max(200),
  subject: z.string().trim().min(1).max(120),
  grade: clampedOptionalString(100),
  lessonSummary: clampedOptionalString(1200),
  scenarioScript: z.string().trim().min(5).max(2000),
  persona: z.enum(['disruptive', 'gifted', 'shy', 'skeptical', 'mixed_class']).default('disruptive'),
  difficulty: z.enum(['gentle', 'realistic', 'challenging']).default('realistic'),
  language: z.enum(['ar', 'en']).default('ar'),
  history: z
    .array(
      z.object({
        role: z.enum(['teacher', 'student']),
        text: z.string().max(1200),
      })
    )
    .max(24)
    .default([]),
  teacherMessage: clampedOptionalString(1200),
  isOpening: z.boolean().default(false),
});

const lessonAssistantSchema = z.object({
  lessonTitle: z.string().trim().min(1).max(220),
  subject: z.string().trim().min(1).max(120),
  stage: clampedOptionalString(100),
  grade: clampedOptionalString(100),
  durationMinutes: z.coerce.number().int().min(10).max(240).optional(),
  language: z.enum(['ar', 'en']).default('ar'),
  sourceFileName: clampedOptionalString(240),
  sourcePageCount: z.coerce.number().int().min(0).max(500).optional(),
  knowledgeBase: z.object({
    summary: clampedOptionalString(3500),
    sourceVerificationNote: clampedOptionalString(800),
    mainIdeas: z.array(z.string().max(400)).max(20).default([]),
    concepts: z
      .array(
        z.object({
          term: z.string().max(180),
          definition: z.string().max(500),
          pageRef: clampedOptionalString(80),
        })
      )
      .max(25)
      .default([]),
    examples: z.array(z.string().max(400)).max(15).default([]),
    quotes: z.array(z.string().max(500)).max(15).default([]),
    sourceQuestions: z.array(z.string().max(400)).max(15).default([]),
    pageReferences: z.array(z.string().max(240)).max(20).default([]),
    objectives: z.array(z.string().max(350)).max(15).default([]),
    warmUpHook: clampedOptionalString(600),
    contentStages: z
      .array(
        z.object({
          title: z.string().max(200),
          summary: z.string().max(600),
          pageRef: clampedOptionalString(80),
        })
      )
      .max(12)
      .default([]),
    activities: z.array(z.string().max(350)).max(15).default([]),
    teacherNotes: z.array(z.string().max(400)).max(20).default([]),
    sampleQuestions: z.array(z.string().max(350)).max(15).default([]),
  }),
  history: z
    .array(
      z.object({
        role: z.enum(['teacher', 'assistant']),
        text: z.string().max(2000),
      })
    )
    .max(14)
    .default([]),
  question: z.string().trim().min(2).max(1600),
});

export interface AiStudioRoutesDeps {
  generatePackageSchema: z.ZodType<{
    form: Record<string, unknown>;
    analysis: Record<string, unknown>;
  }>;
  formatAiError: (err: unknown, fallbackArabic: string) => { status: number; message: string };
}

/**
 * Registers modular AI Studio generation endpoints (presentation decks, slide visuals,
 * single-item regeneration, competitions, educational games, reels, TTS audio, executive summaries,
 * engagement coaching, classroom roleplay, grounded lesson assistant, and voice transcription).
 */
export function registerAiStudioRoutes(app: Express, deps: AiStudioRoutesDeps): void {
  const { generatePackageSchema, formatAiError } = deps;

  // 2b. Generate / rebuild full interactive presentation deck strictly applying approved pedagogical rules
  app.post(
    '/api/ai/generate-presentation',
    verifyFirebaseToken,
    aiRateLimiter(20, 10 * 60 * 1000),
    enforceTeacherDailyQuota('ai_op'),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const parsed = generatePackageSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'بيانات توليد العرض التقديمي غير مكتملة أو غير صالحة.' });
          return;
        }
        const form = parsed.data.form as unknown as NewProjectFormInput;
        const result = await generateOfficialPresentationDeck({
          form,
          analysis: parsed.data.analysis as unknown as SourceAnalysis,
          slideCount: Math.min(25, Math.max(10, form.requestedSlides || 12)),
        });
        res.json(result);
      } catch (err) {
        console.error('Generate presentation error:', err);
        const mapped = formatAiError(err, 'حدث خطأ أثناء توليد العرض التقديمي.');
        res.status(mapped.status).json({ error: mapped.message });
      }
    }
  );

  const hexColorOptional = z
    .string()
    .trim()
    .regex(/^#[0-9A-Fa-f]{6}$/)
    .optional();

  const slideVisualInputSchema = z.object({
    slide: z
      .object({
        id: z.string().max(120).optional(),
        title: z.string().trim().min(1).max(260),
        subtitle: z.string().max(260).optional(),
        bullets: z.array(z.string().max(500)).max(12).optional(),
        layout: z.string().max(40).optional(),
      })
      .passthrough(),
    subject: clampedOptionalString(120),
    language: z.enum(['ar', 'en']).optional().default('ar'),
    primaryColor: hexColorOptional,
    accentColor: hexColorOptional,
    includeChart: z.boolean().optional().default(false),
    customImagePrompt: clampedOptionalString(1000),
  });

  const deckVisualsInputSchema = z.object({
    slides: z
      .array(
        z
          .object({
            id: z.string().max(120).optional(),
            title: z.string().max(260).default(''),
            layout: z.string().max(40).optional(),
          })
          .passthrough()
      )
      .min(1)
      .max(30),
    subject: clampedOptionalString(120),
    grade: clampedOptionalString(100),
    language: z.enum(['ar', 'en']).optional().default('ar'),
    primaryColor: hexColorOptional,
    accentColor: hexColorOptional,
  });

  // 2c. Generate bespoke editorial SVG illustration & optional chart inspired by a single slide's Image Prompt
  app.post(
    '/api/ai/generate-slide-visual',
    verifyFirebaseToken,
    aiRateLimiter(40, 10 * 60 * 1000),
    enforceTeacherDailyQuota('ai_op'),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const parsed = slideVisualInputSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'بيانات الشريحة غير مكتملة أو تتجاوز الحد المسموح.' });
          return;
        }
        const { slide, subject, language, primaryColor, accentColor, includeChart, customImagePrompt } =
          parsed.data;
        const result = await generateCustomSlideVisual({
          slide: slide as unknown as Parameters<typeof generateCustomSlideVisual>[0]['slide'],
          subject: subject || 'التربية الدينية',
          language,
          primaryColor,
          accentColor,
          includeChart,
          customImagePrompt,
        });
        res.json(result);
      } catch (err) {
        console.error('Generate slide visual error:', err);
        const mapped = formatAiError(err, 'تعذر توليد الرسم التوضيحي لهذه الشريحة.');
        res.status(mapped.status).json({ error: mapped.message });
      }
    }
  );

  // 2d. Batch-generate realistic editorial illustrations across all slides from each slide's visualDirection.imagePrompt
  app.post(
    '/api/ai/generate-deck-visuals',
    verifyFirebaseToken,
    aiRateLimiter(15, 10 * 60 * 1000),
    enforceTeacherDailyQuota('ai_op'),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const parsed = deckVisualsInputSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'لا توجد شرائح صالحة لتوليد رسومها التوضيحية.' });
          return;
        }
        const { slides, subject, grade, language, primaryColor, accentColor } = parsed.data;
        const result = await generateDeckSlideVisualsFromPrompts({
          slides: slides as unknown as Parameters<typeof generateDeckSlideVisualsFromPrompts>[0]['slides'],
          subject: subject || 'التربية الدينية',
          grade,
          language,
          primaryColor,
          accentColor,
        });
        res.json(result);
      } catch (err) {
        console.error('Generate deck visuals error:', err);
        const mapped = formatAiError(err, 'تعذر توليد الرسوم التوضيحية لجميع الشرائح.');
        res.status(mapped.status).json({ error: mapped.message });
      }
    }
  );

  // 3. Regenerate a single element without rebuilding the whole project
  app.post(
    '/api/ai/regenerate-item',
    verifyFirebaseToken,
    aiRateLimiter(30, 10 * 60 * 1000),
    enforceTeacherDailyQuota('ai_op'),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const parsed = regenerateItemSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'بيانات إعادة التوليد غير صالحة.' });
          return;
        }

        const result = await regenerateSingleElement({
          elementType: parsed.data.elementType,
          currentItem: parsed.data.currentItem,
          instruction: parsed.data.instruction,
          lessonContext: parsed.data.lessonContext,
        });
        res.json(result);
      } catch (err) {
        console.error('Regenerate item error:', err);
        const mapped = formatAiError(err, 'تعذر إعادة توليد العنصر المطلوب.');
        res.status(mapped.status).json({ error: mapped.message });
      }
    }
  );

  // 3b. Generate a modern educational electronic competition grounded in the lesson content
  app.post(
    '/api/ai/generate-competition',
    verifyFirebaseToken,
    aiRateLimiter(20, 10 * 60 * 1000),
    enforceTeacherDailyQuota('ai_op'),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const parsed = generateCompetitionSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'بيانات إعداد المسابقة الإلكترونية غير مكتملة أو غير صالحة.' });
          return;
        }
        const result = await generateElectronicCompetition(parsed.data);
        res.json(result);
      } catch (err) {
        console.error('Generate competition error:', err);
        const mapped = formatAiError(err, 'تعذر توليد المسابقة الإلكترونية بالذكاء الاصطناعي.');
        res.status(mapped.status).json({ error: mapped.message });
      }
    }
  );

  // 3c. Generate an age-adapted interactive educational game grounded in the lesson content
  app.post(
    '/api/ai/generate-game',
    verifyFirebaseToken,
    aiRateLimiter(20, 10 * 60 * 1000),
    enforceTeacherDailyQuota('ai_op'),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const parsed = generateGameSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'بيانات إعداد اللعبة التعليمية غير مكتملة أو غير صالحة.' });
          return;
        }
        const result = await generateEducationalGame(parsed.data);
        res.json(result);
      } catch (err) {
        console.error('Generate educational game error:', err);
        const mapped = formatAiError(err, 'تعذر توليد اللعبة التفاعلية بالذكاء الاصطناعي.');
        res.status(mapped.status).json({ error: mapped.message });
      }
    }
  );

  // 3d. Generate an educational 9:16 Reels script strictly grounded in the lesson content
  app.post(
    '/api/ai/generate-reel',
    verifyFirebaseToken,
    aiRateLimiter(20, 10 * 60 * 1000),
    enforceTeacherDailyQuota('ai_op'),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const parsed = generateReelSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'بيانات إعداد فيديو الريلز التربوي غير مكتملة أو غير صالحة.' });
          return;
        }
        const result = await generateEducationalReelScript(parsed.data);
        res.json(result);
      } catch (err) {
        console.error('Generate educational reel error:', err);
        const mapped = formatAiError(err, 'تعذر توليد سيناريو فيديو الريلز التربوي بالذكاء الاصطناعي.');
        res.status(mapped.status).json({ error: mapped.message });
      }
    }
  );

  // 3e. Generate Arabic/English educational voiceover (WAV) for a Reel scene via Gemini TTS
  app.post(
    '/api/ai/generate-reel-audio',
    verifyFirebaseToken,
    aiRateLimiter(80, 10 * 60 * 1000),
    enforceTeacherDailyQuota('ai_op'),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const parsed = generateReelAudioSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'نص التعليق الصوتي غير صالح أو يتجاوز الطول المسموح.' });
          return;
        }
        const result = await generateReelSceneVoiceover(parsed.data);
        res.json(result);
      } catch (err) {
        console.error('Generate reel audio error:', err);
        const mapped = formatAiError(err, 'تعذر توليد التعليق الصوتي لهذا المشهد.');
        res.status(mapped.status).json({ error: mapped.message });
      }
    }
  );

  // 3f. Convert Official Lesson Prep Plan or Lesson Summary to downloadable WAV audio via Gemini TTS
  app.post(
    '/api/ai/generate-lesson-audio',
    verifyFirebaseToken,
    aiRateLimiter(40, 10 * 60 * 1000),
    enforceTeacherDailyQuota('ai_op'),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const parsed = generateLessonAudioSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'نص التحضير أو الملخص غير صالح أو يتجاوز الطول المسموح (6500 حرف).' });
          return;
        }
        const result = await generateLessonAudioBriefing(parsed.data);
        res.json(result);
      } catch (err) {
        console.error('Generate lesson audio error:', err);
        const mapped = formatAiError(err, 'تعذر تحويل التحضير إلى ملف صوتي حاليًا.');
        res.status(mapped.status).json({ error: mapped.message });
      }
    }
  );

  // 3g. Generate a crisp smart executive summary for an existing lesson card on Home page
  app.post(
    '/api/ai/generate-executive-summary',
    verifyFirebaseToken,
    aiRateLimiter(40, 10 * 60 * 1000),
    enforceTeacherDailyQuota('ai_op'),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const parsed = generateExecutiveSummarySchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'بيانات الدرس غير مكتملة لتوليد الملخص التنفيذي.' });
          return;
        }
        const result = await generateLessonExecutiveSummary(parsed.data);
        res.json(result);
      } catch (err) {
        console.error('Generate executive summary error:', err);
        const mapped = formatAiError(err, 'تعذر توليد الملخص التنفيذي للدرس بالذكاء الاصطناعي.');
        res.status(mapped.status).json({ error: mapped.message });
      }
    }
  );

  // 3h. Analyze lesson content & activities to generate AI Student Enthusiasm Boosters
  app.post(
    '/api/ai/analyze-engagement',
    verifyFirebaseToken,
    aiRateLimiter(40, 10 * 60 * 1000),
    enforceTeacherDailyQuota('ai_op'),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const parsed = analyzeEngagementSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'بيانات الدرس غير مكتملة لتحليل حماس الطلاب.' });
          return;
        }
        const result = await analyzeLessonEngagementBoost(parsed.data);
        res.json(result);
      } catch (err) {
        console.error('Analyze engagement error:', err);
        const mapped = formatAiError(err, 'تعذر توليد نصائح رفع حماس الطلاب بالذكاء الاصطناعي.');
        res.status(mapped.status).json({ error: mapped.message });
      }
    }
  );

  // 3i. Classroom Management Roleplay Simulator (AI plays disruptive/gifted/shy/skeptical/mixed student)
  app.post(
    '/api/ai/classroom-roleplay',
    verifyFirebaseToken,
    aiRateLimiter(60, 10 * 60 * 1000),
    enforceTeacherDailyQuota('ai_op'),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const parsed = classroomRoleplaySchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'بيانات سيناريو المحاكاة الصفية غير مكتملة أو غير صالحة.' });
          return;
        }
        const result = await simulateClassroomRoleplayTurn(parsed.data);
        res.json(result);
      } catch (err) {
        console.error('Classroom roleplay error:', err);
        const mapped = formatAiError(err, 'تعذر تشغيل جولة المحاكاة الصفية حاليًا.');
        res.status(mapped.status).json({ error: mapped.message });
      }
    }
  );

  // 3i-2. Smart Lesson Knowledge Assistant (Grounded Q&A over uploaded lesson files & analysis)
  app.post(
    '/api/ai/lesson-assistant',
    verifyFirebaseToken,
    aiRateLimiter(60, 10 * 60 * 1000),
    enforceTeacherDailyQuota('ai_op'),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const parsed = lessonAssistantSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({
            error: 'سؤال المعلم أو بيانات قاعدة معرفة الدرس غير صالحة أو تتجاوز الحد المسموح.',
          });
          return;
        }
        const result = await askLessonKnowledgeAssistant(parsed.data);
        res.json(result);
      } catch (err) {
        console.error('Smart lesson assistant error:', err);
        const mapped = formatAiError(err, 'تعذر الحصول على رد من مساعد الحصة الذكي حاليًا.');
        res.status(mapped.status).json({ error: mapped.message });
      }
    }
  );
}
