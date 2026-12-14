import type { AppLanguage, LessonProject } from '../types/lesson';
import { enforceTwelverSalutation } from '../services/islamicSalutationGuard';

export type FlashcardCategory =
  | 'lesson_plan_concept'
  | 'islamic_term'
  | 'verse_hadith'
  | 'core_concept'
  | 'quiz_prep'
  | 'custom';

export type FlashcardConfidence = 'unseen' | 'hard' | 'good' | 'mastered';

export interface FlashcardMediaAsset {
  imageUrl?: string;
  imageAttribution?: string;
  /** Verbatim teacher-uploaded image data URL — never cropped, modified, or overwritten */
  imageDataUrl?: string;
  captionAr?: string;
}

export interface StudyFlashcardItem extends FlashcardMediaAsset {
  id: string;
  category: FlashcardCategory;
  term: string;
  definition: string;
  hint?: string;
  pageRef?: string;
  /** Human-readable provenance label (e.g. Lesson Plan · Content Stage) */
  sourceSection?: string;
  isCustom?: boolean;
}

export interface FlashcardReviewProgress {
  confidenceById: Record<string, FlashcardConfidence>;
  reviewCountById: Record<string, number>;
  customCards: StudyFlashcardItem[];
  hiddenCardIds: string[];
  cardImagesById?: Record<string, FlashcardMediaAsset>;
  sessionsCompleted: number;
  lastStudiedAt?: number;
}

export interface FlashcardMasteryStats {
  total: number;
  mastered: number;
  good: number;
  hard: number;
  unseen: number;
  needsReviewCount: number;
  masteryPct: number;
  readyForQuiz: boolean;
}

export interface QuickRecallOption {
  id: string;
  text: string;
  isCorrect: boolean;
}

export interface ConceptMatchTile {
  tileId: string;
  cardId: string;
  side: 'term' | 'definition';
  text: string;
  category: FlashcardCategory;
  sourceSection?: string;
}

export interface ConceptMatchBoard {
  terms: ConceptMatchTile[];
  definitions: ConceptMatchTile[];
  pairCount: number;
}

const STORAGE_KEY_PREFIX = 'smart_teacher_flashcard_review_v2_';

function cleanText(raw: string | undefined | null): string {
  return enforceTwelverSalutation(String(raw || '').replace(/\s+/g, ' ').trim());
}

function truncateText(raw: string, maxLen: number): string {
  const text = cleanText(raw);
  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen - 1).trim()}…`;
}

function buildVerseRecallPrompt(quoteText: string, isRtl: boolean): string {
  const words = cleanText(quoteText).split(' ');
  if (words.length <= 7) {
    return isRtl
      ? `اشرح دلالة الشاهد الشرعي:\n«${cleanText(quoteText)}»`
      : `Explain the meaning of this citation:\n"${cleanText(quoteText)}"`;
  }
  const opening = words.slice(0, 6).join(' ');
  return isRtl
    ? `أكمل الشاهد الشرعي وبيّن دلالته:\n«${opening} ...»`
    : `Complete the citation and explain its significance:\n"${opening} ..."`
}

function hashId(seed: string): string {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

/**
 * Splits a "Term: Explanation" or "المفهوم — الشرح" key point into a term/definition pair
 * when both sides carry meaningful instructional text.
 */
function parseStructuredConceptLine(raw: string): { term: string; definition: string } | null {
  const cleaned = cleanText(raw).replace(/^[-•▪*]\s*/, '');
  if (!cleaned || cleaned.length < 10) return null;
  const match = cleaned.match(/^([^:–—\-]{2,72})\s*[:：–—]\s*(.{8,})$/);
  if (!match) return null;
  const term = cleanText(match[1]);
  const definition = cleanText(match[2]);
  if (!term || !definition || term.split(' ').length > 10) return null;
  return { term, definition };
}

/**
 * Extracts structured key concepts directly from the project's Lesson Plan:
 * - Content stages (`contentStages` titles, summaries, and structured `keyPoints`)
 * - Official lesson preparation rows (`officialPrepForm.rows` objectives, steps, citations, assessment)
 * - Critical-thinking conceptual prompts (`criticalQuestions`)
 * - Real-life conceptual applications (`realLifeApplications`)
 */
export function extractLessonPlanKeyConcepts(
  project: LessonProject,
  lang: AppLanguage
): StudyFlashcardItem[] {
  const plan = project.lessonPlan;
  if (!plan) return [];

  const isRtl = lang === 'ar';
  const extracted: StudyFlashcardItem[] = [];
  const seen = new Set<string>();

  const pushUnique = (card: StudyFlashcardItem) => {
    const term = cleanText(card.term);
    const definition = cleanText(card.definition);
    if (!term || !definition) return;
    const key = term.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    extracted.push({
      ...card,
      term,
      definition,
      hint: card.hint ? cleanText(card.hint) : undefined,
      pageRef: card.pageRef ? cleanText(card.pageRef) : undefined,
      sourceSection: card.sourceSection ? cleanText(card.sourceSection) : undefined,
    });
  };

  // A. Lesson Plan Content Stages & Key Points
  (plan.contentStages || []).forEach((stage, stageIdx) => {
    if (!stage || typeof stage !== 'object') return;
    const stageTitle = cleanText(stage.title);
    const stageSummary = cleanText(stage.summary);
    const keyPoints = (stage.keyPoints || []).map(cleanText).filter(Boolean);

    // First extract explicit "Concept: Explanation" items inside keyPoints
    let parsedFromPoints = 0;
    keyPoints.forEach((kp, kpIdx) => {
      const parsed = parseStructuredConceptLine(kp);
      if (parsed) {
        parsedFromPoints += 1;
        pushUnique({
          id: `lp_kp_${stageIdx}_${kpIdx}_${hashId(parsed.term)}`,
          category: 'lesson_plan_concept',
          term: parsed.term,
          definition: parsed.definition,
          hint: isRtl
            ? `مفهوم مستخلص من محور «${stageTitle || 'خطة الدرس'}»`
            : `Concept extracted from "${stageTitle || 'Lesson Plan'}"`,
          pageRef: stage.pageRef || undefined,
          sourceSection: isRtl ? 'خطة الدرس · نقاط المحور' : 'Lesson Plan · Key Point',
        });
      }
    });

    // Add stage synthesis concept card combining summary + bullet points
    if (stageTitle && (stageSummary || keyPoints.length > 0)) {
      const bulletBlock =
        keyPoints.length > 0 && parsedFromPoints === 0
          ? `\n• ${keyPoints.slice(0, 4).join('\n• ')}`
          : '';
      const def = `${stageSummary}${bulletBlock}`.trim();
      if (def) {
        pushUnique({
          id: `lp_stage_${stageIdx}_${hashId(stageTitle)}`,
          category: 'lesson_plan_concept',
          term: stageTitle,
          definition: def,
          hint: isRtl
            ? `محور أساسي في خطة الدرس${stage.pageRef ? ` · ${stage.pageRef}` : ''}`
            : `Core lesson plan stage${stage.pageRef ? ` · ${stage.pageRef}` : ''}`,
          pageRef: stage.pageRef || undefined,
          sourceSection: isRtl ? 'خطة الدرس · محاور المحتوى' : 'Lesson Plan · Content Stage',
        });
      }
    }
  });

  // B. Official Lesson Preparation Table Rows (Objectives, Steps, Citations, Assessment)
  (plan.officialPrepForm?.rows || []).forEach((row, rowIdx) => {
    if (!row || typeof row !== 'object') return;
    const objective = cleanText(row.objective);
    const steps = cleanText(row.stepsAndActivities);
    const citations = cleanText(row.examplesAndCitations);
    const assessment = cleanText(row.assessment);
    const bloom = cleanText(row.bloomLevel);
    const method = cleanText(row.method);

    if (!objective) return;
    const answerParts: string[] = [];
    if (steps) answerParts.push(truncateText(steps, 220));
    if (citations) {
      answerParts.push(isRtl ? `شاهد / مثال: ${truncateText(citations, 180)}` : `Example / Citation: ${truncateText(citations, 180)}`);
    }
    if (assessment) {
      answerParts.push(isRtl ? `تحقّق من الفهم: ${truncateText(assessment, 160)}` : `Check understanding: ${truncateText(assessment, 160)}`);
    }
    if (answerParts.length === 0) return;

    pushUnique({
      id: `lp_row_${row.id || rowIdx}_${hashId(objective.slice(0, 52))}`,
      category: 'lesson_plan_concept',
      term: objective,
      definition: answerParts.join('\n\n'),
      hint: [
        bloom ? (isRtl ? `مستوى بلوم: ${bloom}` : `Bloom: ${bloom}`) : '',
        method ? (isRtl ? `الطريقة: ${method}` : `Method: ${method}`) : '',
      ]
        .filter(Boolean)
        .join(' · ') || (isRtl ? 'هدف ومفهوم من جدول التحضير' : 'Official prep table objective'),
      pageRef: row.pageRef || undefined,
      sourceSection: bloom
        ? isRtl
          ? `جدول التحضير · ${bloom}`
          : `Prep Sheet · ${bloom}`
        : isRtl
        ? 'جدول التحضير المعتمد'
        : 'Official Prep Sheet',
    });
  });

  // C. Lesson Plan Critical Thinking Questions & Conceptual Insights
  (plan.criticalQuestions || []).forEach((cq, idx) => {
    if (!cq || typeof cq !== 'object') return;
    const q = cleanText(cq.question);
    const insight = cleanText(cq.expectedInsight);
    if (!q || !insight) return;
    pushUnique({
      id: `lp_cq_${idx}_${hashId(q.slice(0, 48))}`,
      category: 'lesson_plan_concept',
      term: q,
      definition: insight,
      hint: isRtl ? 'سؤال تفكير ناقد من خطة الدرس' : 'Critical-thinking concept from lesson plan',
      sourceSection: isRtl ? 'خطة الدرس · التفكير الناقد' : 'Lesson Plan · Critical Insight',
    });
  });

  // D. Real-Life Applications synthesized from Lesson Plan (up to 3 structured cards)
  (plan.realLifeApplications || []).slice(0, 3).forEach((appText, idx) => {
    const parsed = parseStructuredConceptLine(appText);
    if (!parsed) return;
    pushUnique({
      id: `lp_app_${idx}_${hashId(parsed.term)}`,
      category: 'lesson_plan_concept',
      term: parsed.term,
      definition: parsed.definition,
      hint: isRtl ? 'تطبيق حياتي لمفاهيم الدرس' : 'Real-life application of lesson concept',
      sourceSection: isRtl ? 'خطة الدرس · تطبيق حياتي' : 'Lesson Plan · Application',
    });
  });

  return extracted;
}

/**
 * Extracts a rich, deduplicated deck of Lesson Plan key concepts, Islamic terms,
 * verses/hadiths, core principles, and pre-quiz Q&A flashcards directly from the lesson project.
 */
export function buildLessonFlashcards(
  project: LessonProject,
  lang: AppLanguage
): StudyFlashcardItem[] {
  const isRtl = lang === 'ar';
  const deck: StudyFlashcardItem[] = [];
  const seenKeys = new Set<string>();

  const pushCard = (card: StudyFlashcardItem) => {
    const normTerm = cleanText(card.term).toLowerCase();
    const normDef = cleanText(card.definition);
    if (!normTerm || !normDef) return;
    if (seenKeys.has(normTerm)) return;
    seenKeys.add(normTerm);
    deck.push({
      ...card,
      term: cleanText(card.term),
      definition: cleanText(card.definition),
      hint: card.hint ? cleanText(card.hint) : undefined,
      pageRef: card.pageRef ? cleanText(card.pageRef) : undefined,
      sourceSection: card.sourceSection ? cleanText(card.sourceSection) : undefined,
    });
  };

  // 0. Key concepts extracted directly from the Lesson Plan (content stages, prep rows, critical questions)
  extractLessonPlanKeyConcepts(project, lang).forEach((card) => {
    pushCard(card);
  });

  // 1. Key Islamic terms & definitions from source analysis
  (project.analysis?.concepts || []).forEach((concept, idx) => {
    if (!concept || typeof concept !== 'object') return;
    const term = cleanText(concept.term);
    const definition = cleanText(concept.definition);
    if (!term || !definition) return;
    pushCard({
      id: `term_${idx}_${hashId(term)}`,
      category: 'islamic_term',
      term,
      definition,
      hint: isRtl
        ? `مصطلح شرعي ومفهوم أساسي${concept.pageRef ? ` · ${concept.pageRef}` : ''}`
        : `Core Islamic term${concept.pageRef ? ` · ${concept.pageRef}` : ''}`,
      pageRef: concept.pageRef,
    });
  });

  // 2. Existing interactive lesson flashcards (teacher-curated or AI-generated)
  (project.interactiveLesson?.flashcards || []).forEach((fc, idx) => {
    const front = cleanText(fc.front);
    const back = cleanText(fc.back);
    if (!front || !back) return;
    pushCard({
      id: fc.id || `il_fc_${idx}_${hashId(front)}`,
      category: 'islamic_term',
      term: front,
      definition: back,
      hint: isRtl ? 'بطاقة مفاهيم من الدرس التفاعلي' : 'Interactive lesson concept card',
      pageRef: fc.pageRef,
      imageUrl: fc.imageUrl,
      imageAttribution: fc.imageAttribution,
      imageDataUrl: fc.imageDataUrl,
    });
  });

  // 3. Quranic verses, Hadiths, and verified Islamic citations
  (project.analysis?.quotes || []).forEach((quote, idx) => {
    if (!quote || typeof quote !== 'object') return;
    const fullQuote = cleanText(quote.text);
    if (!fullQuote) return;
    const prompt = buildVerseRecallPrompt(fullQuote, isRtl);
    const answerText = quote.note
      ? `${fullQuote}\n\n${quote.note}`
      : fullQuote;
    pushCard({
      id: `quote_${idx}_${hashId(fullQuote.slice(0, 48))}`,
      category: 'verse_hadith',
      term: prompt,
      definition: answerText,
      hint: isRtl
        ? `شاهد قرآني أو حديث شريف${quote.pageRef ? ` · ${quote.pageRef}` : ''}`
        : `Quranic verse or Hadith${quote.pageRef ? ` · ${quote.pageRef}` : ''}`,
      pageRef: quote.pageRef,
    });
  });

  // 4. Core lesson principles & main ideas
  (project.analysis?.mainIdeas || []).forEach((idea, idx) => {
    if (!idea || typeof idea !== 'object') return;
    const title = cleanText(idea.title);
    const details = cleanText(idea.details);
    if (!title || !details) return;
    pushCard({
      id: `idea_${idx}_${hashId(title)}`,
      category: 'core_concept',
      term: isRtl ? `وضّح المبدأ / الفكرة: ${title}` : `Explain concept: ${title}`,
      definition: details,
      hint: isRtl ? 'فكرة رئيسة في الدرس' : 'Core lesson principle',
      pageRef: idea.pageRef,
    });
  });

  // 5. High-yield pre-quiz review questions from the lesson's Question Bank
  (project.questionBank || []).slice(0, 10).forEach((q, idx) => {
    const questionText = cleanText(q.question);
    const answerText = cleanText(q.answer);
    if (!questionText || !answerText) return;
    const fullBack = q.explanation
      ? `${answerText}\n\n${cleanText(q.explanation)}`
      : answerText;
    pushCard({
      id: `quiz_${q.id || idx}_${hashId(questionText.slice(0, 48))}`,
      category: 'quiz_prep',
      term: questionText,
      definition: fullBack,
      hint: q.bloomLevel
        ? isRtl
          ? `توقّع اختبار · مستوى بلوم: ${q.bloomLevel}`
          : `Quiz prep · Bloom: ${q.bloomLevel}`
        : isRtl
        ? 'سؤال مراجعة قبل الاختبار'
        : 'Pre-quiz review question',
    });
  });

  // 6. Fallback from slides or interactive stages when lesson analysis is minimal
  if (deck.length < 3) {
    (project.interactiveLesson?.stages || []).forEach((stage, idx) => {
      const title = cleanText(stage.title);
      const body = cleanText(stage.keyTakeaway || stage.body);
      if (!title || !body) return;
      pushCard({
        id: `stage_${idx}_${hashId(title)}`,
        category: 'core_concept',
        term: title,
        definition: body,
        hint: isRtl ? 'خلاصة محطة تعليمية' : 'Lesson stage takeaway',
      });
    });
  }

  if (deck.length < 3) {
    (project.presentation?.slides || []).forEach((slide, idx) => {
      const title = cleanText(slide.title);
      const bullets = (slide.bullets || []).map(cleanText).filter(Boolean).join('\n• ');
      if (!title || !bullets) return;
      pushCard({
        id: `slide_${idx}_${hashId(title)}`,
        category: 'core_concept',
        term: title,
        definition: `• ${bullets}`,
        hint: isRtl ? 'ملخص شريحة العرض' : 'Slide key points',
      });
    });
  }

  return deck;
}

export function getCategoryLabel(
  category: FlashcardCategory,
  lang: AppLanguage
): string {
  const isRtl = lang === 'ar';
  switch (category) {
    case 'lesson_plan_concept':
      return isRtl ? 'مفاهيم خطة الدرس' : 'Lesson Plan Concepts';
    case 'islamic_term':
      return isRtl ? 'المصطلحات والمفاهيم' : 'Islamic Terms';
    case 'verse_hadith':
      return isRtl ? 'الشواهد والآيات' : 'Verses & Hadiths';
    case 'core_concept':
      return isRtl ? 'الأفكار والأحكام' : 'Core Principles';
    case 'quiz_prep':
      return isRtl ? 'توقعات الاختبار' : 'Quiz Prep';
    case 'custom':
      return isRtl ? 'بطاقات مخصّصة' : 'Custom Cards';
  }
}

export function createEmptyFlashcardProgress(): FlashcardReviewProgress {
  return {
    confidenceById: {},
    reviewCountById: {},
    customCards: [],
    hiddenCardIds: [],
    cardImagesById: {},
    sessionsCompleted: 0,
  };
}

export function loadFlashcardProgress(projectId: string): FlashcardReviewProgress {
  if (typeof window === 'undefined') return createEmptyFlashcardProgress();
  try {
    const raw = window.localStorage.getItem(`${STORAGE_KEY_PREFIX}${projectId}`);
    if (!raw) return createEmptyFlashcardProgress();
    const parsed = JSON.parse(raw) as Partial<FlashcardReviewProgress>;
    return {
      confidenceById:
        parsed.confidenceById && typeof parsed.confidenceById === 'object'
          ? parsed.confidenceById
          : {},
      reviewCountById:
        parsed.reviewCountById && typeof parsed.reviewCountById === 'object'
          ? parsed.reviewCountById
          : {},
      customCards: Array.isArray(parsed.customCards) ? parsed.customCards : [],
      hiddenCardIds: Array.isArray(parsed.hiddenCardIds) ? parsed.hiddenCardIds : [],
      cardImagesById:
        parsed.cardImagesById && typeof parsed.cardImagesById === 'object'
          ? parsed.cardImagesById
          : {},
      sessionsCompleted:
        typeof parsed.sessionsCompleted === 'number' ? parsed.sessionsCompleted : 0,
      lastStudiedAt:
        typeof parsed.lastStudiedAt === 'number' ? parsed.lastStudiedAt : undefined,
    };
  } catch {
    return createEmptyFlashcardProgress();
  }
}

export function saveFlashcardProgress(
  projectId: string,
  progress: FlashcardReviewProgress
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `${STORAGE_KEY_PREFIX}${projectId}`,
      JSON.stringify(progress)
    );
  } catch {
    // Ignore storage quota errors in restricted browser contexts
  }
}

export function computeFlashcardMasteryStats(
  cards: StudyFlashcardItem[],
  confidenceById: Record<string, FlashcardConfidence>
): FlashcardMasteryStats {
  const total = cards.length;
  let mastered = 0;
  let good = 0;
  let hard = 0;
  let unseen = 0;

  for (const card of cards) {
    const status = confidenceById[card.id] || 'unseen';
    if (status === 'mastered') mastered += 1;
    else if (status === 'good') good += 1;
    else if (status === 'hard') hard += 1;
    else unseen += 1;
  }

  const masteryPct = total > 0 ? Math.round((mastered / total) * 100) : 0;
  const needsReviewCount = hard + good + unseen;
  const readyForQuiz = total > 0 && masteryPct >= 75 && hard === 0;

  return {
    total,
    mastered,
    good,
    hard,
    unseen,
    needsReviewCount,
    masteryPct,
    readyForQuiz,
  };
}

/**
 * Generates up to 4 shuffled choices for Quick Pre-Quiz Recall Mode.
 * Prioritizes distractors from the same category for meaningful discrimination.
 */
export function buildQuickRecallOptions(
  target: StudyFlashcardItem,
  allCards: StudyFlashcardItem[],
  reverseDirection: boolean
): QuickRecallOption[] {
  const correctText = reverseDirection
    ? truncateText(target.term, 140)
    : truncateText(target.definition, 165);

  const others = allCards.filter((c) => c.id !== target.id);
  const sameCategory = others.filter((c) => c.category === target.category);
  const diffCategory = others.filter((c) => c.category !== target.category);

  const orderedPool = [...sameCategory, ...diffCategory];
  const distractors: QuickRecallOption[] = [];
  const usedTexts = new Set<string>([correctText.toLowerCase()]);

  for (const candidate of orderedPool) {
    if (distractors.length >= 3) break;
    const text = reverseDirection
      ? truncateText(candidate.term, 140)
      : truncateText(candidate.definition, 165);
    const key = text.toLowerCase();
    if (!text || usedTexts.has(key)) continue;
    usedTexts.add(key);
    distractors.push({
      id: candidate.id,
      text,
      isCorrect: false,
    });
  }

  const combined: QuickRecallOption[] = [
    { id: target.id, text: correctText, isCorrect: true },
    ...distractors,
  ];

  // Deterministic-feeling Fisher-Yates shuffle
  for (let i = combined.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [combined[i], combined[j]] = [combined[j], combined[i]];
  }
  return combined;
}

/**
 * Builds a shuffled 2-column Concept Match study board (up to `maxPairs` cards)
 * pairing key concepts/terms on one side with their verified definitions on the other.
 */
export function buildConceptMatchBoard(
  cards: StudyFlashcardItem[],
  maxPairs = 6
): ConceptMatchBoard {
  const usable = cards
    .filter((c) => Boolean(cleanText(c.term)) && Boolean(cleanText(c.definition)))
    .slice(0, Math.max(2, Math.min(maxPairs, cards.length)));

  const shuffle = <T,>(arr: T[]): T[] => {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };

  const terms: ConceptMatchTile[] = shuffle(
    usable.map((c) => ({
      tileId: `term_${c.id}`,
      cardId: c.id,
      side: 'term' as const,
      text: truncateText(c.term, 110),
      category: c.category,
      sourceSection: c.sourceSection,
    }))
  );

  const definitions: ConceptMatchTile[] = shuffle(
    usable.map((c) => ({
      tileId: `def_${c.id}`,
      cardId: c.id,
      side: 'definition' as const,
      text: truncateText(c.definition, 145),
      category: c.category,
      sourceSection: c.sourceSection,
    }))
  );

  return {
    terms,
    definitions,
    pairCount: usable.length,
  };
}

function escapeHtml(raw: string): string {
  return enforceTwelverSalutation(String(raw || ''))
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isSafePrintCardImage(src?: string): boolean {
  if (!src) return false;
  return (
    /^https:\/\//i.test(src) ||
    /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(src)
  );
}

export function buildPrintableFlashcardsHtml(
  project: LessonProject,
  cards: StudyFlashcardItem[],
  lang: AppLanguage,
  schoolName?: string
): string {
  const isRtl = lang === 'ar';
  const cardsHtml = cards
    .map((c, idx) => {
      const imgSrc = c.imageDataUrl || c.imageUrl;
      const isUploaded = Boolean(c.imageDataUrl);
      const imgHtml = isSafePrintCardImage(imgSrc)
        ? `<div class="card-img-wrap"><img src="${escapeHtml(imgSrc!)}" alt="${escapeHtml(c.term)}" class="card-img ${isUploaded ? 'uploaded' : ''}" referrerpolicy="no-referrer" /></div>`
        : '';
      return `
      <div class="pair">
        <div class="card front">
          <div class="meta">${escapeHtml(getCategoryLabel(c.category, lang))} · #${idx + 1}</div>
          ${imgHtml}
          <div class="body">${escapeHtml(c.term).replace(/\n/g, '<br/>')}</div>
          ${c.pageRef ? `<div class="ref">${escapeHtml(c.pageRef)}</div>` : ''}
        </div>
        <div class="card back">
          <div class="meta">${isRtl ? 'الإجابة / التعريف الموثّق' : 'Verified Answer / Definition'} · #${idx + 1}</div>
          <div class="body">${escapeHtml(c.definition).replace(/\n/g, '<br/>')}</div>
        </div>
      </div>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="${lang}" dir="${isRtl ? 'rtl' : 'ltr'}">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(project.title)} — ${isRtl ? 'بطاقات المراجعة السريعة' : 'Study Flashcards'}</title>
<style>
  @page { size: A4 portrait; margin: 12mm; }
  body { font-family: 'Cairo', 'Tajawal', Arial, sans-serif; color: #0B1F3A; margin: 0; }
  .head { border-bottom: 2px solid #14532D; padding-bottom: 8px; margin-bottom: 14px; }
  .head h1 { margin: 0; font-size: 17px; color: #14532D; }
  .head p { margin: 4px 0 0; font-size: 11px; color: #475569; }
  .pair { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 10px; break-inside: avoid; }
  .card { border: 1.5px dashed #94A3B8; border-radius: 10px; padding: 12px; min-height: 94px; display: flex; flex-direction: column; justify-content: space-between; }
  .front { background: #F8FAFC; border-color: #0B1F3A; }
  .back { background: #FFFDF7; border-color: #C6A253; }
  .meta { font-size: 10px; font-weight: 700; color: #64748B; margin-bottom: 6px; }
  .card-img-wrap { width: 100%; height: 76px; border-radius: 7px; overflow: hidden; margin-bottom: 8px; background: #F1F5F9; display: flex; align-items: center; justify-content: center; }
  .card-img { width: 100%; height: 100%; object-fit: cover; }
  .card-img.uploaded { object-fit: contain; }
  .body { font-size: 12px; line-height: 1.65; font-weight: 600; }
  .ref { font-size: 10px; color: #A58032; margin-top: 6px; font-weight: 700; }
</style>
</head>
<body>
  <div class="head">
    <h1>${escapeHtml(project.title)} — ${isRtl ? 'بطاقات مراجعة المصطلحات والمفاهيم قبل الاختبار' : 'Pre-Quiz Flashcard Review Deck'}</h1>
    <p>${escapeHtml([project.subject, project.grade, schoolName].filter(Boolean).join(' · '))}</p>
  </div>
  ${cardsHtml}
</body>
</html>`;
}
