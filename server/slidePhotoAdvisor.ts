import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { PresentationSlide } from '../src/types/lesson';
import { generateWithBackupProviders, hasConfiguredBackupProviders } from './aiFailoverProvider';
import { enforceTwelverSalutation } from '../src/services/islamicSalutationGuard';

export interface SlidePhotoConceptPlan {
  conceptTitleAr: string;
  reasonAr: string;
  englishQuery: string;
}

export interface DeckSlidePhotoPlan {
  slideId: string;
  needsPhoto: boolean;
  englishQuery: string;
  captionAr: string;
}

const FAST_MODEL = 'gemini-4-hydrogen';

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function parseJsonSafe<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1)) as T;
      } catch {
        return fallback;
      }
    }
    return fallback;
  }
}

function sanitizeEnglishPhotoQuery(raw: string): string {
  return (raw || '')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/[^a-zA-Z0-9\s-]/g, ' ')
    .replace(/\b(photo|photograph|image|picture|realistic|high|resolution|clipart|cartoon|illustration|vector|icon|background|wallpaper|4k|hd)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .slice(0, 4)
    .join(' ');
}

/**
 * Uses Gemini (with backup failover) to deeply read an Arabic/English slide's title AND paragraphs (bullets)
 * and propose 3–4 concrete, realistic, culturally appropriate photographic concepts with precision
 * English photography queries for Openverse & Wikimedia Commons.
 */
export async function suggestPhotoConceptsForSlide(params: {
  slideTitle: string;
  slideSubtitle?: string;
  bullets?: string[];
  sacredCitation?: string;
  lessonTitle: string;
  subject: string;
  grade?: string;
  excludeQueries?: string[];
  language?: 'ar' | 'en';
}): Promise<SlidePhotoConceptPlan[]> {
  const bulletsText = (params.bullets || [])
    .filter((b) => Boolean(b && b.trim()))
    .slice(0, 6)
    .map((b, i) => `${i + 1}. ${b.trim()}`)
    .join('\n');

  const excludedText =
    params.excludeQueries && params.excludeQueries.length > 0
      ? `\nDO NOT repeat these previous queries; propose fresh, different visual angles:\n- ${params.excludeQueries.slice(0, 8).join('\n- ')}`
      : '';

  const prompt = `You are a senior documentary photo editor for an Arabic Islamic & School Education platform (Twelver Shia / المذهب الشيعي الإثني عشري).
Analyze the slide's EXACT title and lesson paragraphs below and propose 4 DISTINCT, REAL-WORLD photographic concepts that visually match the actual meaning of the slide.

Lesson Title: ${params.lessonTitle}
Subject: ${params.subject || 'التربية الدينية'}
Grade: ${params.grade || 'المرحلة المدرسية'}
Slide Title: ${params.slideTitle}
Slide Subtitle: ${params.slideSubtitle || ''}
Sacred Citation / Quote: ${params.sacredCitation || ''}
Slide Paragraphs / Bullets:
${bulletsText || '(No bullets provided — rely on slide title & lesson context)'}
${excludedText}

STRICT REALISM & TWELVER SHIA CURRICULAR RULES:
1. Every \`englishQuery\` MUST describe a CONCRETE, REAL-WORLD photographable scene/object in 2 to 4 simple English nouns that exist on Wikimedia Commons & Openverse (e.g., "open quran wooden stand", "imam ali shrine najaf", "imam husayn shrine karbala", "imam reza shrine mashhad", "al kadhimiya mosque baghdad", "al askari shrine samarra", "prophets mosque medina", "kaaba mecca grand mosque", "turquoise islamic dome architecture", "islamic library manuscripts books", "olive tree sunrise nature", "students classroom teamwork books", "helping hands charity food", "water droplets fountain", "mountain sunrise sky", "brass balance scale").
2. NEVER use abstract concepts ("ethics", "honesty", "objective", "faith", "summary", "question"), NEVER use clipart/dartboards ("target", "bullseye", "question mark"), NEVER depict prophets, Imams, or Lady Fatima (عليها السلام) or suggest paintings/portraits of holy figures, NEVER suggest churches/cathedrals/statues/idols.
3. Make the 4 concepts meaningfully DIFFERENT from each other (e.g., one Islamic heritage/shrine/mosque architecture photo, one daily-life/family/classroom/humanitarian or nature contemplation photo, one Quran/manuscript/study photo, one concrete symbolic real-world object) — all tightly anchored to the slide's paragraphs!
4. Write \`conceptTitleAr\` (short, clear Arabic title, 3–7 words) and \`reasonAr\` (one concise Arabic sentence explaining how this real photo illustrates the slide's title/paragraphs). Always write «صلى الله عليه وآله وسلم» exclusively if mentioning Prophet Muhammad (never abbreviate or shorten it).

Return strictly valid JSON: { "concepts": [ { "conceptTitleAr": "...", "reasonAr": "...", "englishQuery": "..." } ] }`;

  const schema = {
    type: Type.OBJECT,
    properties: {
      concepts: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            conceptTitleAr: { type: Type.STRING },
            reasonAr: { type: Type.STRING },
            englishQuery: { type: Type.STRING },
          },
          required: ['conceptTitleAr', 'reasonAr', 'englishQuery'],
        },
      },
    },
    required: ['concepts'],
  };

  let rawText: string | undefined;

  try {
    const ai = createGeminiClient();
    if (ai) {
      const response = await ai.models.generateContent({
        model: FAST_MODEL,
        contents: prompt,
        config: {
          systemInstruction:
            'You are a documentary educational photo curator. Output strictly valid JSON matching the schema. Always use realistic photographable concrete subjects.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: schema,
        },
      });
      rawText = response.text;
    } else if (hasConfiguredBackupProviders()) {
      const backup = await generateWithBackupProviders({
        taskName: 'suggestPhotoConceptsForSlide',
        systemInstruction:
          'You are a documentary educational photo curator. Output strictly valid JSON with a "concepts" array.',
        prompt,
        expectJson: true,
        maxTokens: 900,
        timeoutMs: 14_000,
      });
      rawText = backup.text;
    }
  } catch (err) {
    console.warn('[SlidePhotoAdvisor] Primary concept suggestion failed, trying backup:', err instanceof Error ? err.message : err);
    if (hasConfiguredBackupProviders()) {
      try {
        const backup = await generateWithBackupProviders({
          taskName: 'suggestPhotoConceptsForSlide_fallback',
          systemInstruction:
            'You are a documentary educational photo curator. Output strictly valid JSON with a "concepts" array.',
          prompt,
          expectJson: true,
          maxTokens: 900,
          timeoutMs: 14_000,
        });
        rawText = backup.text;
      } catch {
        // Fall through to deterministic fallback below
      }
    }
  }

  const parsed = parseJsonSafe<{ concepts?: SlidePhotoConceptPlan[] }>(rawText, { concepts: [] });
  const seen = new Set<string>();
  const clean: SlidePhotoConceptPlan[] = [];

  for (const item of parsed.concepts || []) {
    const q = sanitizeEnglishPhotoQuery(item.englishQuery);
    if (!q || q.length < 3 || seen.has(q.toLowerCase())) continue;
    seen.add(q.toLowerCase());
    clean.push({
      conceptTitleAr: enforceTwelverSalutation((item.conceptTitleAr || '').trim()).slice(0, 80),
      reasonAr: enforceTwelverSalutation((item.reasonAr || '').trim()).slice(0, 160),
      englishQuery: q,
    });
    if (clean.length >= 4) break;
  }

  return clean;
}

/**
 * Plans concrete, realistic, non-repeating English photography queries for an entire presentation deck
 * in ONE fast batch Gemini call by reading every slide's title AND paragraphs (bullets).
 */
export async function planDeckPhotoQueriesWithAi(params: {
  slides: PresentationSlide[];
  lessonTitle: string;
  subject: string;
}): Promise<Map<string, DeckSlidePhotoPlan>> {
  const resultMap = new Map<string, DeckSlidePhotoPlan>();
  if (!params.slides.length) return resultMap;

  const compactSlides = params.slides.slice(0, 24).map((s, idx) => ({
    slideId: s.id,
    index: idx + 1,
    layout: s.layout,
    title: s.title,
    subtitle: s.subtitle || '',
    bullets: (s.bullets || []).slice(0, 4),
    hasUploadedImage: Boolean(s.imageDataUrl),
    hasChartOrTable: Boolean(
      (s.chartData && s.chartData.values?.length >= 2) ||
        (s.tableData && s.tableData.rows?.length > 0)
    ),
  }));

  const prompt = `You are a documentary photo editor for an Arabic educational presentation platform (Twelver Shia Islamic Education & School Curriculum).
Read EVERY slide's title AND bullets (paragraphs) below, and assign a UNIQUE, CONCRETE, REAL-WORLD English photography query (2–4 simple concrete nouns) that genuinely matches that slide's real content on Wikimedia Commons & Openverse.

Lesson Title: ${params.lessonTitle}
Subject: ${params.subject || 'التربية الدينية'}

Slides:
${JSON.stringify(compactSlides)}

STRICT RULES (TWELVER SHIA EDUCATIONAL PHOTOGRAPHY):
1. If \`hasUploadedImage\` or \`hasChartOrTable\` is true, OR layout is "section_divider", "timeline_infographic", "quote_spotlight", "pedagogical_arc", "evidence_pillars", or "cause_effect", set \`needsPhoto: false\`.
2. Every \`englishQuery\` MUST be concrete, realistic, and photographable (e.g., "open quran calligraphy wood", "imam ali shrine najaf", "imam husayn shrine karbala", "imam reza shrine mashhad", "prophets mosque medina dome", "kaaba mecca architecture", "turquoise islamic dome tiles", "islamic library manuscripts books", "students classroom teamwork", "helping hands charity food", "green olive tree sunlight", "mountain sunrise sky", "water fountain courtyard").
3. NEVER repeat the exact same query on two different slides.
4. NEVER use clipart/dartboards ("target", "bullseye", "question mark"), NEVER use abstract words ("honesty", "goal", "summary"), NEVER suggest churches/crosses/statues/idols, and NEVER suggest portraits, paintings, or depictions of Prophets, Imams, or Lady Fatima (عليها السلام).
5. Write a concise Arabic \`captionAr\` (4–9 words) explaining how the photo relates to the slide's paragraph, always using «صلى الله عليه وآله وسلم» if mentioning the Prophet.

Return strictly valid JSON: { "plans": [ { "slideId": "...", "needsPhoto": true, "englishQuery": "...", "captionAr": "..." } ] }`;

  const schema = {
    type: Type.OBJECT,
    properties: {
      plans: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            slideId: { type: Type.STRING },
            needsPhoto: { type: Type.BOOLEAN },
            englishQuery: { type: Type.STRING },
            captionAr: { type: Type.STRING },
          },
          required: ['slideId', 'needsPhoto', 'englishQuery', 'captionAr'],
        },
      },
    },
    required: ['plans'],
  };

  let rawText: string | undefined;

  try {
    const ai = createGeminiClient();
    if (ai) {
      const res = await ai.models.generateContent({
        model: FAST_MODEL,
        contents: prompt,
        config: {
          systemInstruction:
            'You are a documentary photo editor for Arabic school & Islamic education presentations. Output strictly valid JSON.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: schema,
        },
      });
      rawText = res.text;
    } else if (hasConfiguredBackupProviders()) {
      const backup = await generateWithBackupProviders({
        taskName: 'planDeckPhotoQueriesWithAi',
        systemInstruction: 'Output strictly valid JSON with a "plans" array.',
        prompt,
        expectJson: true,
        maxTokens: 1600,
        timeoutMs: 18_000,
      });
      rawText = backup.text;
    }
  } catch (err) {
    console.warn('[SlidePhotoAdvisor] Deck batch plan failed:', err instanceof Error ? err.message : err);
  }

  const parsed = parseJsonSafe<{ plans?: DeckSlidePhotoPlan[] }>(rawText, { plans: [] });
  for (const plan of parsed.plans || []) {
    if (!plan.slideId) continue;
    const cleanQ = sanitizeEnglishPhotoQuery(plan.englishQuery);
    resultMap.set(plan.slideId, {
      slideId: plan.slideId,
      needsPhoto: Boolean(plan.needsPhoto && cleanQ.length >= 3),
      englishQuery: cleanQ,
      captionAr: enforceTwelverSalutation((plan.captionAr || '').trim()).slice(0, 100),
    });
  }

  return resultMap;
}

export interface FlashcardPhotoInput {
  id: string;
  term: string;
  definition: string;
  category?: string;
}

export interface FlashcardPhotoPlan {
  cardId: string;
  englishQuery: string;
  captionAr: string;
}

/**
 * Plans concrete, realistic, non-repeating English photography queries for a batch of educational flashcards
 * aligned with Twelver Shia Islamic Education & school curricula.
 */
export async function planCardsPhotoQueriesWithAi(params: {
  cards: FlashcardPhotoInput[];
  lessonTitle: string;
  subject: string;
}): Promise<Map<string, FlashcardPhotoPlan>> {
  const resultMap = new Map<string, FlashcardPhotoPlan>();
  if (!params.cards.length) return resultMap;

  const compactCards = params.cards.slice(0, 20).map((c, idx) => ({
    cardId: c.id,
    index: idx + 1,
    category: c.category || 'concept',
    term: (c.term || '').slice(0, 140),
    definition: (c.definition || '').slice(0, 220),
  }));

  const prompt = `You are a documentary photo editor for an Arabic educational flashcard platform (Twelver Shia Islamic Education & School Curriculum).
Read each flashcard's term and definition below, and assign a UNIQUE, CONCRETE, REAL-WORLD English photography query (2–4 simple concrete nouns) that genuinely represents the card on Wikimedia Commons & Openverse.

Lesson Title: ${params.lessonTitle}
Subject: ${params.subject || 'التربية الدينية'}

Flashcards:
${JSON.stringify(compactCards)}

STRICT REALISM & TWELVER SHIA RULES:
1. Every \`englishQuery\` MUST be a concrete real-world photographable scene/object (e.g., "open quran wooden stand", "imam ali shrine najaf", "imam husayn shrine karbala", "imam reza shrine mashhad", "prophets mosque medina", "kaaba mecca mosque", "islamic manuscript calligraphy", "mosque ablution fountain water", "students classroom library", "helping hands charity food", "olive tree sunlight", "mountain sunrise horizon", "brass balance scale books").
2. NEVER repeat the same \`englishQuery\` across cards.
3. NEVER use abstract words ("faith", "concept", "ethics", "summary"), NEVER use clipart/icons/dartboards, NEVER suggest churches/statues/idols, and NEVER suggest portraits, paintings, or depictions of Prophets, Imams, or Lady Fatima (عليها السلام).
4. Write a concise Arabic \`captionAr\` (3–7 words) describing the real photo; always write «صلى الله عليه وآله وسلم» if mentioning Prophet Muhammad.

Return strictly valid JSON: { "plans": [ { "cardId": "...", "englishQuery": "...", "captionAr": "..." } ] }`;

  const schema = {
    type: Type.OBJECT,
    properties: {
      plans: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            cardId: { type: Type.STRING },
            englishQuery: { type: Type.STRING },
            captionAr: { type: Type.STRING },
          },
          required: ['cardId', 'englishQuery', 'captionAr'],
        },
      },
    },
    required: ['plans'],
  };

  let rawText: string | undefined;
  try {
    const ai = createGeminiClient();
    if (ai) {
      const res = await ai.models.generateContent({
        model: FAST_MODEL,
        contents: prompt,
        config: {
          systemInstruction:
            'You are a documentary photo editor for Arabic school & Islamic education flashcards. Output strictly valid JSON.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: schema,
        },
      });
      rawText = res.text;
    } else if (hasConfiguredBackupProviders()) {
      const backup = await generateWithBackupProviders({
        taskName: 'planCardsPhotoQueriesWithAi',
        systemInstruction: 'Output strictly valid JSON with a "plans" array.',
        prompt,
        expectJson: true,
        maxTokens: 1400,
        timeoutMs: 16_000,
      });
      rawText = backup.text;
    }
  } catch (err) {
    console.warn('[SlidePhotoAdvisor] Flashcard batch plan failed:', err instanceof Error ? err.message : err);
  }

  const parsed = parseJsonSafe<{ plans?: FlashcardPhotoPlan[] }>(rawText, { plans: [] });
  for (const plan of parsed.plans || []) {
    if (!plan.cardId) continue;
    const cleanQ = sanitizeEnglishPhotoQuery(plan.englishQuery);
    if (!cleanQ || cleanQ.length < 3) continue;
    resultMap.set(plan.cardId, {
      cardId: plan.cardId,
      englishQuery: cleanQ,
      captionAr: enforceTwelverSalutation((plan.captionAr || '').trim()).slice(0, 90),
    });
  }

  return resultMap;
}

