import type {
  PresentationSlide,
  SlideLayoutType,
  SlidePedagogicalRole,
  SlideVisualDirection,
} from '../types/lesson';

export interface PresentationComplianceReport {
  totalSlides: number;
  structureSequencePassed: boolean;
  structureIssues: string[];
  doubleSlidePassed: boolean;
  totalInquirySlides: number;
  pairedInquirySlides: number;
  unpairedSlideNumbers: number[];
  rule6x6Passed: boolean;
  maxBulletsFound: number;
  maxWordsFound: number;
  denseSlideNumbers: number[];
  visualDirectionPassed: boolean;
  visualDirectionCompleteCount: number;
  missingVisualSlideNumbers: number[];
  strategyLinkedPassed: boolean;
  closingHomeworkPresent: boolean;
  isYoungLearners: boolean;
  overallScore: number;
}

export interface PresentationEnforcementContext {
  title: string;
  subject: string;
  grade?: string;
  stage?: string;
  language: 'ar' | 'en';
}

const MAX_BULLETS_6X6 = 6; // Up to 6 well-structured comprehensive points per slide
const MAX_WORDS_6X6 = 28; // Allow complete, clear educational explanations, definitions, and proofs without mutilation

/**
 * Detects whether the lesson targets children / primary / elementary grades
 * so slides automatically adopt livelier colors, larger typography, and kid-friendly artwork.
 */
export function isYoungLearnersLesson(grade?: string, stage?: string): boolean {
  const combined = `${grade || ''} ${stage || ''}`.toLowerCase();
  if (!combined.trim()) return false;
  return /(ابتدائي|الابتدائية|الطفولة|روضة|تمهيدي|أطفال|براعم|الصف الأول|الصف الثاني|الصف الثالث|الصف الرابع|الصف الخامس|الصف السادس|الأول الابتدائي|الثاني الابتدائي|الثالث الابتدائي|الرابع الابتدائي|الخامس الابتدائي|السادس الابتدائي|حلقة أولى|الحلقة الأولى|حلقة ثانية|الحلقة الثانية|primary|elementary|kindergarten|kids|grade\s*[1-6]\b)/i.test(
    combined
  );
}

export function isInquiryOrQuestionSlide(slide: PresentationSlide): boolean {
  if (slide.slideRole === 'inquiry_activity' || slide.slideRole === 'closing_question') {
    return true;
  }
  return slide.layout === 'activity' || slide.layout === 'quiz' || slide.layout === 'assessment';
}

export function isAnswerOrFeedbackSlide(slide: PresentationSlide): boolean {
  return (
    slide.layout === 'answer_feedback' ||
    slide.slideRole === 'answer_feedback' ||
    slide.slideRole === 'closing_answer'
  );
}

export function isSummarySlide(slide: PresentationSlide): boolean {
  return slide.slideRole === 'summary' || slide.layout === 'summary';
}

export function isClosingQuestionSlide(slide: PresentationSlide): boolean {
  return slide.slideRole === 'closing_question' || slide.layout === 'assessment';
}

export function isClosingAnswerSlide(slide: PresentationSlide): boolean {
  return slide.slideRole === 'closing_answer';
}

export function countWords(text: string): number {
  return (text || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

/**
 * Normalizes slide bullets cleanly while preserving complete educational explanations,
 * concept definitions, proofs, and examples (up to 6 rich bullets, up to 28 words each).
 * Only trims runaway paragraphs beyond maxWordsHard at natural sentence boundaries.
 */
export function normalizeBullets6x6(bullets: string[] | undefined, maxWordsHard = MAX_WORDS_6X6): string[] {
  if (!Array.isArray(bullets)) return [];
  return bullets
    .map((b) => (typeof b === 'string' ? b.replace(/\s+/g, ' ').trim() : ''))
    .filter(Boolean)
    .slice(0, MAX_BULLETS_6X6)
    .map((line) => {
      const words = line.split(/\s+/);
      if (words.length <= maxWordsHard) return line;
      const sentences = line.split(/(?<=[.؟!؛])\s+/);
      if (sentences.length > 1) {
        let acc = '';
        for (const s of sentences) {
          const candidate = acc ? `${acc} ${s}` : s;
          if (candidate.split(/\s+/).length <= maxWordsHard) {
            acc = candidate;
          } else {
            break;
          }
        }
        if (acc && acc.split(/\s+/).length >= 5) {
          return acc;
        }
      }
      return `${words.slice(0, maxWordsHard).join(' ')}…`;
    });
}

function getDefaultTeachingStrategy(slide: PresentationSlide, isRtl: boolean): string | undefined {
  if (slide.teachingStrategy?.trim()) return slide.teachingStrategy.trim();
  if (slide.layout === 'warmup' || slide.slideRole === 'warmup') {
    return isRtl ? 'العصف الذهني والمناقشة' : 'Brainstorming & Discussion';
  }
  if (slide.layout === 'quiz') {
    return isRtl ? 'أسئلة التفكير السريعة (اختيار ونقاش)' : 'Quick Thinking Check';
  }
  if (slide.layout === 'activity' || slide.slideRole === 'inquiry_activity') {
    return isRtl ? 'التعلم التعاوني وحل المشكلات' : 'Cooperative Problem Solving';
  }
  if (slide.layout === 'assessment' || slide.slideRole === 'closing_question') {
    return isRtl ? 'المناقشة التأملية والتطبيق العملي' : 'Reflective Discussion & Practice';
  }
  return undefined;
}

function getDefaultLayoutSuggestion(layout: SlideLayoutType, isRtl: boolean): string {
  const mapAr: Record<SlideLayoutType, string> = {
    cover: 'غلاف افتتاحي بمساحة بيضاء متوازنة وعنوان واضح مع استراتيجية التدريس ورقم الصفحة',
    section_divider: 'شريحة فاصل فصل بصرية عالية التباين تهيّئ الطلبة للانتقال إلى محور جديد في الدرس',
    warmup: 'إطار علوي للنص أو الموقف المشوّق يتبعه تقسيم نظيف لسؤال التهيئة ومساحة بيضاء مريحة',
    objectives: 'مسار متدرج أو بطاقات مرقمة واضحة تعبّر عمّا سيفهمه الطالب أو يطبّقه بنهاية الحصة',
    content_split: 'عمودان متوازنان (فكرة واحدة مركزة بنقاط قصيرة + رسم توضيحي أو شكل بياني في PowerPoint)',
    multi_column: 'تخطيط متعدد الأعمدة (عمودان أو ثلاثة أعمدة منظمة ببطاقات ملونة وعناوين واضحة)',
    comparison_vs: 'مقارنة بصرية ثنائية العمود بشارة VS مركزية لعرض الفروق أو الأوجه المتقابلة بوضوح',
    kpi_spotlight: 'بطاقات أرقام ومحاور بارزة تسلّط الضوء على أبرز القيم والحقائق المفتاحية في الدرس',
    bloom_ladder: 'سلّم بلوم المعرفي المتدرج بأشكال متصاعدة تعكس مستويات التفكير من الفهم حتى الإبداع',
    pedagogical_arc: 'إنفوغرافيك مسار التسلسل التربوي للحصة بميداليات مرقمة وبطاقات مراحل متصلة على شريط تقدّم ذهبي',
    evidence_pillars: 'إنفوغرافيك أعمدة الأركان والشواهد الشرعية بعارضة علوية جامعة وأعمدة متوازنة وقاعدة راسخة',
    cause_effect: 'إنفوغرافيك السبب والأثر السلوكي والتربوي يربط كل منطلق بنتيجته المباشرة عبر أسهم تحليلية واضحة',
    quote_spotlight: 'بطاقة اقتباس أو شاهد محوري بإطار لوني مميّز وعناصر تأمل وتطبيق مرافقة',
    timeline_infographic: 'إنفوغرافيك المخطط الزمني للحصة بتوزيع الدقائق والمراحل والأنشطة على خط زمني متدرج',
    cards_grid: 'شبكة بطاقات ملونة قليلة النص ومتباينة لعرض المقارنات أو العناصر الأساسية بوضوح',
    diagram_flow: 'مخطط انسيابي بأشكال وأسهم توضيحية متصلة (PowerPoint Shapes) لتبسيط التسلسل',
    activity: 'عمودان: نشاط تفاعلي قصير مرتبط باستراتيجية التدريس + توجيه بصري (دون كشف الإجابة)',
    answer_feedback: 'بطاقة خضراء زمردية واضحة للإجابة النموذجية والتعليل + شريط سفلي لسؤال تقويم بنائي سريع',
    quiz: 'سؤال تفكير قصير مع خيارات واضحة لإشراك الطلاب وقياس الفهم أولًا بأول',
    assessment: 'بطاقة تقويم ختامي وربط بالحياة مع صندوق واضح للتكليف البسيط',
    summary: 'خريطة مفاهيم أو رسم بياني مختصر يراجع أبرز نقاط الدرس بنظرة واحدة',
  };
  const mapEn: Record<SlideLayoutType, string> = {
    cover: 'Clean title cover with balanced whitespace, teaching strategy badge, and textbook page reference',
    section_divider: 'High-contrast executive chapter divider signaling a clean pedagogical transition',
    warmup: 'Engaging opening frame with relatable hook, inquiry question, and breathing room',
    objectives: 'Numbered measurable learning outcomes showing what students will understand or apply',
    content_split: 'Balanced two-column split: one core idea with concise keywords + illustrative PowerPoint graphic',
    multi_column: 'Structured 2- or 3-column editorial card layout with accent headers and crisp hierarchy',
    comparison_vs: 'Dual-column visual VS comparison panels highlighting contrasts cleanly',
    kpi_spotlight: 'Bold KPI spotlight cards showcasing key numbers, milestones, or core concepts',
    bloom_ladder: 'Stepped Bloom cognitive ladder visualizing ascending levels of mastery',
    pedagogical_arc: 'Connected pedagogical sequence arc infographic mapping lesson stages along a golden progression rail',
    evidence_pillars: 'Architectural pillars & verified evidence infographic with crown header, columns, and unifying foundation',
    cause_effect: 'Cause-to-impact analytical flow pairing root principles with real-life behavioral outcomes',
    quote_spotlight: 'Editorial accent quote spotlight card paired with reflection prompts and attribution',
    timeline_infographic: 'Structured horizontal lesson timeline infographic displaying phases, durations, and milestones',
    cards_grid: 'High-contrast low-density concept cards with generous whitespace',
    diagram_flow: 'Sequential PowerPoint shape flowchart connected with directional arrows',
    activity: 'Two-column active classroom task linked to teaching strategy (answer deferred)',
    answer_feedback: 'Emerald model-answer justification panel + bottom quick formative check banner',
    quiz: 'Short thinking question with clear multiple-choice prompts for live comprehension checks',
    assessment: 'Closing real-life reflection card paired with a simple consolidation homework task',
    summary: 'Focused visual summary chart or concept diagram capturing top lesson takeaways',
  };
  return (isRtl ? mapAr : mapEn)[layout] || (isRtl ? mapAr.content_split : mapEn.content_split);
}

function getDefaultColorCoding(slide: PresentationSlide, isRtl: boolean, kidsMode = false): string {
  if (isAnswerOrFeedbackSlide(slide)) {
    return isRtl
      ? 'أخضر زمردي (#0F766E) واضح للإجابة النموذجية والتعليل، وشريط متباين لسؤال التقويم البنائي السريع'
      : 'Emerald green (#0F766E) frame for model answer & feedback, with contrasting bar for quick check';
  }
  if (kidsMode) {
    return isRtl
      ? 'ألوان حيوية مبهجة وعالية التباين مناسبة للأطفال (نيلي #4338CA مع مرجاني #EA580C وفيروزي #0F9D76) على خلفية دافئة مريحة للعين'
      : 'Vibrant high-contrast kid-friendly palette (Indigo #4338CA, Coral #EA580C, Mint #0F9D76) on a clean warm canvas';
  }
  if (slide.sacredCitation?.trim() || slide.layout === 'warmup' || slide.slideRole === 'warmup') {
    return isRtl
      ? 'إطار ذهبي متباين (#C6A253) بخلفية عاجية دافئة للتمهيد الجاذب، مع تباين خط واضح وثابت'
      : 'Contrasting gold frame (#C6A253) on warm ivory for opening hook, with consistent legible typography';
  }
  if (isInquiryOrQuestionSlide(slide)) {
    return isRtl
      ? 'شارة ذهبية (#C6A253) مع أزرق ملكي (#0B1F3A) لتمييز النشاط التفاعلي وأسئلة التفكير عن شريحة الإجابة'
      : 'Gold badge (#C6A253) with royal navy (#0B1F3A) distinguishing interactive tasks from model answers';
  }
  return isRtl
    ? 'تباين واضح وثابت: عنوان داكن (#0B1F3A) ولمسات تمييز (#C6A253) على مساحة بيضاء مريحة للعين'
    : 'Consistent high-contrast navy (#0B1F3A) headers and gold (#C6A253) accents on an airy white canvas';
}

function getDefaultEnglishImagePrompt(slide: PresentationSlide, ctx: PresentationEnforcementContext): string {
  const subjectHint = ctx.subject || 'education';
  const gradeHint = ctx.grade ? `suitable for ${ctx.grade} students` : 'suitable for school students';
  const isKids = isYoungLearnersLesson(ctx.grade, ctx.stage);
  const isReligious = /(دين|إسلام|قرآن|حديث|فقه|عقيدة|سيرة|توحيد|islamic|religion)/i.test(
    `${ctx.subject} ${ctx.title} ${slide.sacredCitation || ''}`
  );
  const styleMood = isKids
    ? 'cheerful vibrant friendly children textbook illustration, bright harmonious colors, clean simple shapes, joyful educational style'
    : 'clean realistic editorial educational illustration, balanced composition, generous breathing space, warm natural classroom lighting';
  const safetyGuard = isReligious
    ? `${styleMood}, respectful Islamic educational art, no depiction of prophets or sacred figures, no text, no watermarks`
    : `${styleMood}, no text, no letters, no watermarks`;

  if (slide.layout === 'cover') {
    return `Inspiring educational cover visual for a ${subjectHint} lesson ${gradeHint}, clear focal symbol representing the topic, ${safetyGuard}`;
  }
  if (slide.layout === 'warmup' || slide.sacredCitation) {
    return `Relatable everyday curiosity scene opening a ${subjectHint} lesson ${gradeHint}, inviting students to observe and wonder, ${safetyGuard}`;
  }
  if (slide.layout === 'objectives') {
    return `Clean visual illustration of stepping stones and bright learning milestones for ${subjectHint} ${gradeHint}, ${safetyGuard}`;
  }
  if (isAnswerOrFeedbackSlide(slide)) {
    return `Clear educational diagram visual symbolizing verified understanding and discovery for ${subjectHint} ${gradeHint}, emerald and warm gold accents, ${safetyGuard}`;
  }
  if (isInquiryOrQuestionSlide(slide)) {
    return `Engaged students collaborating in a bright classroom with visual cards and diagrams for ${subjectHint} ${gradeHint}, ${safetyGuard}`;
  }
  if (slide.layout === 'summary' || slide.layout === 'diagram_flow') {
    return `Clean visual infographic concept hub showing connected ideas for ${subjectHint} ${gradeHint}, ${safetyGuard}`;
  }
  return `Clear single-concept educational visual illustrating "${slide.title}" in ${subjectHint} ${gradeHint}, ${safetyGuard}`;
}

export function ensureVisualDirection(
  slide: PresentationSlide,
  ctx: PresentationEnforcementContext
): SlideVisualDirection {
  const isRtl = ctx.language !== 'en';
  const existing = slide.visualDirection;
  const layoutSuggestion =
    existing?.layoutSuggestion?.trim() || getDefaultLayoutSuggestion(slide.layout, isRtl);
  const mediaDescription =
    existing?.mediaDescription?.trim() ||
    slide.visualSuggestion?.trim() ||
    (isRtl
      ? `رسم إنفوغرافيك أو صورة تعليمية نظيفة تدعم فكرة "${slide.title}" دون ازدحام بصري`
      : `Clean educational visual or infographic supporting "${slide.title}"`);
  const rawPrompt = existing?.imagePrompt?.trim() || '';
  const hasEnglishChars = /[A-Za-z]{4,}/.test(rawPrompt);
  const imagePrompt = hasEnglishChars ? rawPrompt : getDefaultEnglishImagePrompt(slide, ctx);
  const isKids = isYoungLearnersLesson(ctx.grade, ctx.stage);
  const colorCoding = existing?.colorCoding?.trim() || getDefaultColorCoding(slide, isRtl, isKids);

  return {
    layoutSuggestion,
    mediaDescription,
    imagePrompt,
    colorCoding,
  };
}

function inferSlideRole(slide: PresentationSlide, index: number, total: number): SlidePedagogicalRole {
  if (slide.slideRole) return slide.slideRole;
  if (slide.layout === 'cover' || index === 0) return 'cover';
  if (slide.layout === 'warmup') return 'warmup';
  if (slide.layout === 'objectives') return 'objectives';
  if (slide.layout === 'answer_feedback') {
    return index === total - 1 ? 'closing_answer' : 'answer_feedback';
  }
  if (slide.layout === 'assessment') return 'closing_question';
  if (slide.layout === 'summary') return 'summary';
  if (slide.layout === 'activity' || slide.layout === 'quiz') return 'inquiry_activity';
  return 'content';
}

const VALID_LAYOUTS = new Set<SlideLayoutType>([
  'cover',
  'section_divider',
  'objectives',
  'warmup',
  'content_split',
  'multi_column',
  'comparison_vs',
  'kpi_spotlight',
  'bloom_ladder',
  'pedagogical_arc',
  'evidence_pillars',
  'cause_effect',
  'quote_spotlight',
  'timeline_infographic',
  'cards_grid',
  'diagram_flow',
  'activity',
  'answer_feedback',
  'quiz',
  'summary',
  'assessment',
]);

function sanitizeLayoutForRole(layout: string | undefined, role: SlidePedagogicalRole): SlideLayoutType {
  if (role === 'cover') return 'cover';
  if (role === 'warmup') return 'warmup';
  if (role === 'objectives') return 'objectives';
  if (role === 'answer_feedback' || role === 'closing_answer') return 'answer_feedback';
  if (role === 'closing_question') return 'assessment';
  if (layout && VALID_LAYOUTS.has(layout as SlideLayoutType) && layout !== 'answer_feedback') {
    return layout as SlideLayoutType;
  }
  if (role === 'summary') return 'diagram_flow';
  if (role === 'content') return 'content_split';
  return 'activity';
}

export function enforceSingleSlideRules(
  slide: PresentationSlide,
  ctx: PresentationEnforcementContext,
  index = 0,
  total = 1
): PresentationSlide {
  const slideRole = inferSlideRole(slide, index, total);
  const layout = sanitizeLayoutForRole(slide.layout, slideRole);
  const withRole: PresentationSlide = { ...slide, layout, slideRole };
  const visualDirection = ensureVisualDirection(withRole, ctx);
  const isRtl = ctx.language !== 'en';
  const bullets =
    withRole.layout === 'cover' ? (withRole.bullets || []).slice(0, 2) : normalizeBullets6x6(withRole.bullets);
  const teachingStrategy = getDefaultTeachingStrategy(withRole, isRtl);
  const keyIdea =
    withRole.keyIdea?.trim() ||
    (withRole.title ? withRole.title.trim().slice(0, 80) : undefined);

  return {
    ...withRole,
    keyIdea,
    teachingStrategy,
    bullets,
    visualDirection,
    visualSuggestion:
      withRole.visualSuggestion?.trim() ||
      `${visualDirection.layoutSuggestion} — ${visualDirection.mediaDescription}`,
  };
}

function createPairedAnswerSlide(
  inquirySlide: PresentationSlide,
  isClosing: boolean,
  ctx: PresentationEnforcementContext
): PresentationSlide {
  const isRtl = ctx.language !== 'en';
  const role: SlidePedagogicalRole = isClosing ? 'closing_answer' : 'answer_feedback';
  return enforceSingleSlideRules(
    {
      id: `${inquirySlide.id || `s_${Date.now()}`}_answer`,
      slideNumber: 1,
      layout: 'answer_feedback',
      slideRole: role,
      title: isClosing
        ? isRtl
          ? 'الإجابة النموذجية والتعزيز الإيجابي'
          : 'Model Answer & Positive Reinforcement'
        : isRtl
        ? `الإجابة النموذجية والتغذية الراجعة — ${inquirySlide.title}`
        : `Model Answer & Feedback — ${inquirySlide.title}`,
      subtitle: isClosing
        ? isRtl
          ? 'تعليل مستند إلى المصادر وختام محفّز'
          : 'Source-based justification & encouraging close'
        : isRtl
        ? 'تعليل مستند إلى المصدر بعد النقاش الصفي'
        : 'Source-grounded justification after classroom discussion',
      bullets: isClosing
        ? [
            isRtl ? 'ربط استنتاجات الطلاب بأدلة الكتاب المدرسي' : 'Connect reflections to textbook evidence',
            isRtl ? 'تطبيق قيم الدرس في الحياة اليومية' : 'Apply lesson values in daily life',
          ]
        : [
            inquirySlide.speakerNotes?.trim()
              ? normalizeBullets6x6([inquirySlide.speakerNotes.trim()])[0]
              : isRtl
              ? 'تثبيت الاستنتاج الصحيح بالرجوع لنص المصدر'
              : 'Confirm key takeaway from source text',
            isRtl ? 'مقارنة فرضيات الطلاب بالدليل الوارد بالدرس' : 'Compare student hypotheses against lesson evidence',
          ],
      callout: isClosing
        ? isRtl
          ? 'أحسنتم! تفكيركم الاستقصائي ومشاركتكم أثرت الحصة.'
          : 'Well done! Your inquiry and discussion enriched the lesson.'
        : undefined,
      formativeQuestion: isClosing
        ? undefined
        : isRtl
        ? `تقويم سريع: ما الدليل الأبرز الذي يدعم "${inquirySlide.title}"؟`
        : `Quick check: What key source evidence supports "${inquirySlide.title}"?`,
      speakerNotes: isRtl
        ? 'اعرض هذه الشريحة بعد استماعك لإجابات الطلاب ومناقشتها صفيًا.'
        : 'Reveal this slide only after facilitating student discussion.',
      pageRef: inquirySlide.pageRef,
      origin: inquirySlide.origin || 'source',
    },
    ctx
  );
}

/**
 * Deterministic Pedagogical Enforcer for Presentations:
 * 1. Enforces the Approved 5-Stage Sequence:
 *    Cover -> Warm-Up -> Objectives -> Body (Inquiry/Activity + Answer/Feedback pairs) -> Closing (Summary -> Closing Question -> Closing Answer).
 * 2. Enforces Strict Double-Slide Rule (every activity/inquiry/question/closing_question slide
 *    MUST be immediately followed by an answer_feedback / closing_answer slide).
 * 3. Enforces Strict 6x6 Rule (max 6 concise bullets per slide, max 10 words per bullet).
 * 4. Enforces Mandatory [التوجيه البصري] on 100% of slides (Layout + Media + English Image Prompt + Color Coding).
 */
export function enforcePresentationPedagogicalRules(
  rawSlides: PresentationSlide[],
  ctx: PresentationEnforcementContext
): {
  slides: PresentationSlide[];
  autoCorrections: string[];
  compliance: PresentationComplianceReport;
} {
  const isRtl = ctx.language !== 'en';
  const autoCorrections: string[] = [];
  const normalizedInput = (Array.isArray(rawSlides) ? rawSlides : []).map((s, idx, arr) =>
    enforceSingleSlideRules(s, ctx, idx, arr.length)
  );

  // Separate slides into the 5 approved pedagogical buckets while preserving relative order in the body
  let coverSlide: PresentationSlide | undefined;
  let warmupSlide: PresentationSlide | undefined;
  let objectivesSlide: PresentationSlide | undefined;
  let summarySlide: PresentationSlide | undefined;
  let closingQuestionSlide: PresentationSlide | undefined;
  let closingAnswerSlide: PresentationSlide | undefined;
  const bodySlides: PresentationSlide[] = [];

  for (let i = 0; i < normalizedInput.length; i++) {
    const s = normalizedInput[i];
    if (!coverSlide && (s.slideRole === 'cover' || s.layout === 'cover')) {
      coverSlide = { ...s, layout: 'cover', slideRole: 'cover' };
    } else if (!warmupSlide && (s.slideRole === 'warmup' || s.layout === 'warmup')) {
      warmupSlide = { ...s, layout: 'warmup', slideRole: 'warmup' };
    } else if (!objectivesSlide && (s.slideRole === 'objectives' || s.layout === 'objectives')) {
      objectivesSlide = { ...s, layout: 'objectives', slideRole: 'objectives' };
    } else if (!summarySlide && isSummarySlide(s)) {
      summarySlide = { ...s, slideRole: 'summary' };
    } else if (!closingQuestionSlide && isClosingQuestionSlide(s)) {
      closingQuestionSlide = { ...s, layout: 'assessment', slideRole: 'closing_question' };
    } else if (!closingAnswerSlide && isClosingAnswerSlide(s)) {
      closingAnswerSlide = { ...s, layout: 'answer_feedback', slideRole: 'closing_answer' };
    } else {
      bodySlides.push(s);
    }
  }

  // Ensure mandatory Stage 1: Cover
  if (!coverSlide) {
    coverSlide = enforceSingleSlideRules(
      {
        id: 'slide_cover',
        slideNumber: 1,
        layout: 'cover',
        slideRole: 'cover',
        title: ctx.title,
        subtitle: [ctx.subject, ctx.grade].filter(Boolean).join(' · '),
        bullets: [],
        speakerNotes: isRtl ? `الترحيب بالطلاب وتقديم عنوان الدرس: ${ctx.title}.` : `Introduce lesson: ${ctx.title}.`,
        origin: 'source',
      },
      ctx
    );
  }

  // Ensure mandatory Stage 2: Warm-Up (BEFORE Objectives!)
  if (!warmupSlide) {
    warmupSlide = enforceSingleSlideRules(
      {
        id: 'slide_warmup',
        slideNumber: 2,
        layout: 'warmup',
        slideRole: 'warmup',
        title: isRtl ? 'التهيئة الحافزة والمدخل المشوّق' : 'Engaging Opening Warm-Up',
        subtitle: isRtl ? 'تأمل وموقف استقصائي للنقاش' : 'Real-life curiosity hook',
        bullets: isRtl
          ? ['تأمل موقفًا من حياتك يرتبط بموضوع الدرس', 'ما توقعاتك حول الفكرة الرئيسة اليوم؟']
          : ['Reflect on a real-life scenario linked to today’s topic', 'What hypotheses do you predict?'],
        callout: isRtl ? 'ناقش زميلك دقيقتين قبل استكشاف المصادر' : 'Discuss with a partner before exploring the source',
        speakerNotes: isRtl ? 'أثر فضول الطلاب دون تقديم الإجابة المباشرة.' : 'Spark curiosity without lecturing.',
        origin: 'ai_suggestion',
      },
      ctx
    );
    autoCorrections.push(
      isRtl ? 'أُضيفت شريحة التهيئة الحافزة في موقعها المعتمد بعد الغلاف.' : 'Inserted missing Warm-Up slide after Cover.'
    );
  }

  // Ensure mandatory Stage 3: Objectives (AFTER Warm-Up!)
  if (!objectivesSlide) {
    objectivesSlide = enforceSingleSlideRules(
      {
        id: 'slide_objectives',
        slideNumber: 3,
        layout: 'objectives',
        slideRole: 'objectives',
        title: isRtl ? 'الأهداف التعليمية (مخرجات التعلم)' : 'Learning Objectives',
        subtitle: isRtl ? 'أن يكون الطالب قادرًا في نهاية الدرس على أن:' : 'By the end of the lesson, students can:',
        bullets: isRtl
          ? ['يفسّر المفاهيم الرئيسة الواردة في المصدر', 'يحلّل الأدلة والأمثلة ويستنتج العلاقات', 'يوظّف قيم الدرس في مواقف حياتية']
          : ['Explain core concepts from the source', 'Analyze evidence and draw conclusions', 'Apply takeaways in real life'],
        speakerNotes: isRtl ? 'اعرض مخرجات التعلم المتدرجة وفق مستويات التفكير.' : 'Review graduated objectives.',
        origin: 'ai_suggestion',
      },
      ctx
    );
    autoCorrections.push(
      isRtl ? 'أُضيفت شريحة الأهداف التعليمية في موقعها المعتمد بعد التهيئة.' : 'Inserted missing Objectives slide after Warm-Up.'
    );
  }

  // Check if original order had Objectives before Warm-Up
  const origWarmupIdx = normalizedInput.findIndex((s) => s.slideRole === 'warmup' || s.layout === 'warmup');
  const origObjIdx = normalizedInput.findIndex((s) => s.slideRole === 'objectives' || s.layout === 'objectives');
  if (origWarmupIdx > -1 && origObjIdx > -1 && origObjIdx < origWarmupIdx) {
    autoCorrections.push(
      isRtl
        ? 'تم تصحيح ترتيب الشرائح وفق الهيكلة المعتمدة: العنوان ← التهيئة ← الأهداف ← الصلب ← الخاتمة.'
        : 'Reordered slides to approved sequence: Cover -> Warm-Up -> Objectives -> Body -> Closing.'
    );
  }

  // Stage 4: Body — enforce strict Double-Slide Rule on every inquiry/activity/question slide
  const pairedBody: PresentationSlide[] = [];
  for (let i = 0; i < bodySlides.length; i++) {
    const current = bodySlides[i];
    pairedBody.push(current);

    if (isInquiryOrQuestionSlide(current)) {
      const next = bodySlides[i + 1];
      const hasImmediateAnswer = Boolean(next && isAnswerOrFeedbackSlide(next));
      if (!hasImmediateAnswer) {
        pairedBody.push(createPairedAnswerSlide(current, false, ctx));
        autoCorrections.push(
          isRtl
            ? `تطبيق قاعدة الشريحة المزدوجة: أُضيفت شريحة إجابة نموذجية وتغذية راجعة بعد "${current.title}".`
            : `Double-Slide Rule enforced: inserted paired answer slide after "${current.title}".`
        );
      }
    }
  }

  // Stage 5: Closing — Summary -> Closing Question -> Closing Answer
  if (!summarySlide) {
    summarySlide = enforceSingleSlideRules(
      {
        id: 'slide_summary',
        slideNumber: 1,
        layout: 'diagram_flow',
        slideRole: 'summary',
        title: isRtl ? 'خلاصة الدرس: خريطة المفاهيم' : 'Lesson Summary: Concept Map',
        subtitle: isRtl ? 'أبرز الأفكار المستخلصة من المصادر' : 'Key synthesized takeaways',
        bullets:
          pairedBody
            .filter((s) => !isAnswerOrFeedbackSlide(s))
            .slice(0, 4)
            .map((s) => s.title) || [ctx.title],
        callout: isRtl ? 'تربط هذه الخريطة جميع محاور الدرس في صورة شاملة' : 'Visual synthesis of today’s core ideas',
        speakerNotes: isRtl ? 'لخّص المفاهيم الرئيسة مع الطلاب بصريًا.' : 'Review synthesized takeaways.',
        origin: 'source',
      },
      ctx
    );
    autoCorrections.push(
      isRtl ? 'أُضيفت شريحة خلاصة الدرس في بداية الخاتمة.' : 'Added Summary concept-map slide to Closing section.'
    );
  }

  if (!closingQuestionSlide) {
    closingQuestionSlide = enforceSingleSlideRules(
      {
        id: 'slide_closing_question',
        slideNumber: 1,
        layout: 'assessment',
        slideRole: 'closing_question',
        title: isRtl ? 'الربط بالحياة والتقويم الختامي' : 'Real-Life Reflection & Closing Check',
        subtitle: isRtl ? 'سؤال ختامي تأملي وتكليف بسيط لتثبيت الفهم' : 'Closing reflection & simple practice task',
        teachingStrategy: isRtl ? 'المناقشة التأملية والتطبيق العملي' : 'Reflective Discussion & Practice',
        bullets: isRtl
          ? ['كيف توظّف ما تعلمته اليوم في موقف واقعي؟', 'ما الأثر الإيجابي لهذا التطبيق في مجتمعك؟']
          : ['How will you apply today’s lesson in real life?', 'What positive impact does this create?'],
        homeworkTask: isRtl
          ? `تكليف بسيط: اكتب ثلاث نقاط تلخص بها أبرز ما طبّقته من درس «${ctx.title}» في موقف يومي.`
          : `Simple task: Write 3 bullet points applying "${ctx.title}" to a real-life example.`,
        callout: isRtl ? 'ناقش إجابات الطلاب أولًا قبل الانتقال للشريحة الأخيرة' : 'Discuss reflections before final slide',
        speakerNotes: isRtl ? 'أدر حوارًا تأمليًا سريعًا ووجّه الطلاب إلى التكليف البسيط قبل عرض الإجابة الختامية.' : 'Lead brief reflection and assign the simple consolidation task.',
        origin: 'ai_suggestion',
      },
      ctx
    );
  } else if (!closingQuestionSlide.homeworkTask?.trim()) {
    closingQuestionSlide = {
      ...closingQuestionSlide,
      homeworkTask: isRtl
        ? `تكليف بسيط: طبّق فكرة رئيسة من درس «${ctx.title}» في مثال من حياتك اليومية.`
        : `Simple task: Apply one key concept from "${ctx.title}" to a daily-life example.`,
    };
  }

  if (!closingAnswerSlide) {
    closingAnswerSlide = createPairedAnswerSlide(closingQuestionSlide, true, ctx);
    autoCorrections.push(
      isRtl
        ? 'تطبيق قاعدة الشريحة المزدوجة في الخاتمة: أُضيفت شريحة الإجابة النموذجية والتعزيز الإيجابي.'
        : 'Added Closing Model Answer & Positive Reinforcement slide.'
    );
  }

  const orderedSlides: PresentationSlide[] = [
    coverSlide,
    warmupSlide,
    objectivesSlide,
    ...pairedBody,
    summarySlide,
    closingQuestionSlide,
    closingAnswerSlide,
  ].map((s, idx) => ({
    ...s,
    id: s.id || `slide_${idx + 1}`,
    slideNumber: idx + 1,
  }));

  const compliance = evaluatePresentationCompliance(orderedSlides, ctx);
  return { slides: orderedSlides, autoCorrections, compliance };
}

/**
 * Evaluates live pedagogical compliance of any PresentationSlide[] against all 4 strict criteria:
 * 1. Approved 5-Stage Sequence (Cover -> Warm-Up -> Objectives -> Body -> Closing)
 * 2. Double-Slide Rule (قاعدة الشريحة المزدوجة)
 * 3. Strict 6x6 Rule (max 6 bullets, max 10 words per bullet)
 * 4. Mandatory Visual Direction ([التوجيه البصري] on 100% of slides)
 */
export function evaluatePresentationCompliance(
  slides: PresentationSlide[],
  ctx?: Partial<PresentationEnforcementContext>
): PresentationComplianceReport {
  const list = Array.isArray(slides) ? slides : [];
  const totalSlides = list.length;

  // 1. Sequence check: Cover -> Warm-Up -> Objectives -> Body -> Closing (Summary -> Closing Q -> Closing Answer)
  const structureIssues: string[] = [];
  const coverIdx = list.findIndex((s) => s.slideRole === 'cover' || s.layout === 'cover');
  const warmupIdx = list.findIndex((s) => s.slideRole === 'warmup' || s.layout === 'warmup');
  const objIdx = list.findIndex((s) => s.slideRole === 'objectives' || s.layout === 'objectives');
  const summaryIdx = list.findIndex((s) => isSummarySlide(s));
  const closingQIdx = list.findIndex((s) => isClosingQuestionSlide(s));
  const closingAIdx = list.findIndex((s) => isClosingAnswerSlide(s));

  if (coverIdx !== 0) structureIssues.push('cover');
  if (warmupIdx === -1) structureIssues.push('missing_warmup');
  if (objIdx === -1) structureIssues.push('missing_objectives');
  if (warmupIdx !== -1 && objIdx !== -1 && warmupIdx > objIdx) structureIssues.push('warmup_after_objectives');
  if (summaryIdx === -1) structureIssues.push('missing_summary');
  if (closingQIdx === -1) structureIssues.push('missing_closing_question');
  if (closingAIdx === -1 || (closingQIdx !== -1 && closingAIdx !== closingQIdx + 1)) {
    structureIssues.push('missing_closing_answer');
  }
  if (summaryIdx !== -1 && closingQIdx !== -1 && summaryIdx > closingQIdx) {
    structureIssues.push('summary_after_closing');
  }
  const structureSequencePassed = totalSlides >= 6 && structureIssues.length === 0;

  let totalInquirySlides = 0;
  let pairedInquirySlides = 0;
  const unpairedSlideNumbers: number[] = [];

  let maxBulletsFound = 0;
  let maxWordsFound = 0;
  const denseSlideNumbers: number[] = [];

  let visualDirectionCompleteCount = 0;
  const missingVisualSlideNumbers: number[] = [];
  let strategyTaggedCount = 0;
  let closingHomeworkPresent = false;

  for (let i = 0; i < list.length; i++) {
    const s = list[i];
    const num = i + 1;

    if (s.teachingStrategy?.trim()) {
      strategyTaggedCount += 1;
    }
    if (s.homeworkTask?.trim()) {
      closingHomeworkPresent = true;
    }

    // 2. Double-Slide check
    if (isInquiryOrQuestionSlide(s)) {
      totalInquirySlides += 1;
      const next = list[i + 1];
      if (next && isAnswerOrFeedbackSlide(next)) {
        pairedInquirySlides += 1;
      } else {
        unpairedSlideNumbers.push(num);
      }
    }

    // 3. Concise Keywords & Whitespace check (One Idea Per Slide)
    const bullets = Array.isArray(s.bullets) ? s.bullets.filter((b) => b.trim().length > 0) : [];
    if (bullets.length > maxBulletsFound) maxBulletsFound = bullets.length;
    let slideMaxWords = 0;
    for (const b of bullets) {
      const wc = countWords(b);
      if (wc > slideMaxWords) slideMaxWords = wc;
      if (wc > maxWordsFound) maxWordsFound = wc;
    }
    if (bullets.length > MAX_BULLETS_6X6 || slideMaxWords > MAX_WORDS_6X6) {
      denseSlideNumbers.push(num);
    }

    // 4. Mandatory Visual Direction check
    const vd = s.visualDirection;
    const vdComplete = Boolean(
      vd &&
        vd.layoutSuggestion?.trim() &&
        vd.mediaDescription?.trim() &&
        vd.imagePrompt?.trim() &&
        /[A-Za-z]{4,}/.test(vd.imagePrompt) &&
        vd.colorCoding?.trim()
    );
    if (vdComplete) {
      visualDirectionCompleteCount += 1;
    } else {
      missingVisualSlideNumbers.push(num);
    }
  }

  const doubleSlidePassed = totalInquirySlides === 0 ? totalSlides > 0 : unpairedSlideNumbers.length === 0;
  const rule6x6Passed = denseSlideNumbers.length === 0;
  const visualDirectionPassed = totalSlides > 0 && missingVisualSlideNumbers.length === 0;
  const strategyLinkedPassed = totalSlides > 0 && strategyTaggedCount >= 1;
  const isYoungLearners = isYoungLearnersLesson(ctx?.grade, ctx?.stage);

  const seqScore = structureSequencePassed ? 25 : Math.max(0, 25 - structureIssues.length * 6);
  const doubleScore = totalInquirySlides === 0 ? 25 : Math.round((pairedInquirySlides / totalInquirySlides) * 25);
  const densityScore =
    totalSlides === 0 ? 0 : Math.round(((totalSlides - denseSlideNumbers.length) / totalSlides) * 25);
  const visualScore =
    totalSlides === 0 ? 0 : Math.round((visualDirectionCompleteCount / totalSlides) * 25);

  return {
    totalSlides,
    structureSequencePassed,
    structureIssues,
    doubleSlidePassed,
    totalInquirySlides,
    pairedInquirySlides,
    unpairedSlideNumbers,
    rule6x6Passed,
    maxBulletsFound,
    maxWordsFound,
    denseSlideNumbers,
    visualDirectionPassed,
    visualDirectionCompleteCount,
    missingVisualSlideNumbers,
    strategyLinkedPassed,
    closingHomeworkPresent,
    isYoungLearners,
    overallScore: Math.min(100, seqScore + doubleScore + densityScore + visualScore),
  };
}
