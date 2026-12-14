import { apiGeneratePackage } from './apiClient';
import { generateProjectId } from './projectService';
import { stripAdaptedTitleSuffix } from '../utils/officialPrepHelper';
import type {
  LessonProject,
  NewProjectFormInput,
  SourceAnalysis,
} from '../types/lesson';

export type AdaptMode = 'instant' | 'ai';

export interface AdaptLessonParams {
  title: string;
  stage: string;
  grade: string;
  semester: string;
  durationMinutes: number;
  studentLevel: string;
  requestedSlides: number;
  teachingStyle: string;
  adaptationNote?: string;
}

/**
 * Proportionally rescales an array of positive durations so their integer sum
 * matches `targetTotal` exactly while keeping every segment >= 1 minute whenever possible.
 */
export function rescaleDurations(items: number[], targetTotal: number): number[] {
  if (items.length === 0) return [];
  const safeTarget = Math.max(items.length, Math.round(targetTotal));
  const cleanItems = items.map((v) => (Number.isFinite(v) && v > 0 ? v : 1));
  const currentSum = cleanItems.reduce((acc, v) => acc + v, 0);

  if (currentSum <= 0) {
    const even = Math.floor(safeTarget / items.length);
    const rem = safeTarget - even * items.length;
    return items.map((_, i) => even + (i < rem ? 1 : 0));
  }

  const rawScaled = cleanItems.map((v) => (v / currentSum) * safeTarget);
  const rounded = rawScaled.map((v) => Math.max(1, Math.round(v)));
  let diff = safeTarget - rounded.reduce((acc, v) => acc + v, 0);

  // Distribute rounding remainder across entries with the largest fractional delta
  if (diff !== 0) {
    const order = rawScaled
      .map((val, idx) => ({ idx, frac: val - rounded[idx] }))
      .sort((a, b) => (diff > 0 ? b.frac - a.frac : a.frac - b.frac));

    let guard = 0;
    while (diff !== 0 && guard < 1000) {
      let changed = false;
      for (const entry of order) {
        if (diff === 0) break;
        if (diff > 0) {
          rounded[entry.idx] += 1;
          diff -= 1;
          changed = true;
        } else if (rounded[entry.idx] > 1) {
          rounded[entry.idx] -= 1;
          diff += 1;
          changed = true;
        }
      }
      if (!changed) break;
      guard++;
    }
  }

  return rounded;
}

function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Ensures we always have a valid SourceAnalysis payload for AI Smart Adapt
 * even when duplicating a legacy or sample lesson without raw source files.
 */
export function buildReusableSourceAnalysis(
  source: LessonProject,
  params: AdaptLessonParams
): SourceAnalysis {
  if (source.analysis) {
    const cloned = deepClone(source.analysis);
    return {
      ...cloned,
      suggestedTitle: params.title.trim() || cloned.suggestedTitle || source.title,
      suggestedStage: params.stage || cloned.suggestedStage || source.stage,
      suggestedGrade: params.grade || cloned.suggestedGrade || source.grade,
    };
  }

  const plan = source.lessonPlan;
  const mainIdeas = (plan?.contentStages || []).map((stage) => ({
    title: stage.title,
    details: [stage.summary, ...(stage.keyPoints || [])].filter(Boolean).join(' — '),
    pageRef: stage.pageRef || '1',
  }));

  const concepts = (source.interactiveLesson?.flashcards || []).map((card) => ({
    term: card.front,
    definition: card.back,
    pageRef: card.pageRef || '1',
    origin: 'source' as const,
  }));

  const extractedObjectives = (plan?.objectives || []).map((obj) => ({
    text: obj.text,
    domain: obj.domain,
    pageRef: obj.pageRef || '1',
    origin: obj.origin || ('source' as const),
  }));

  const quotes = (plan?.officialPrepForm?.rows || [])
    .map((r) => r.examplesAndCitations?.trim())
    .filter((t): t is string => Boolean(t && t.length > 6))
    .slice(0, 8)
    .map((text) => ({
      text,
      pageRef: '1',
      requiresTeacherReview: false,
    }));

  const sourceQuestions = (source.questionBank || []).slice(0, 10).map((q) => ({
    question: q.question,
    questionType: q.type,
    pageRef: q.pageRef || '1',
  }));

  return {
    suggestedTitle: params.title.trim() || source.title,
    suggestedSubject: source.subject || 'التربية الدينية',
    suggestedStage: params.stage || source.stage || '',
    suggestedGrade: params.grade || source.grade || '',
    suggestedLessonType: source.lessonType || 'درس نظري تفاعلي',
    isReligiousSubject: /دين|إسلام|قرآن|حديث|فقه|عقيدة|سيرة|تفسير|أخلاق/i.test(source.subject || ''),
    sourceTypeDetected: 'text_document',
    summary:
      plan?.contentStages?.map((s) => `${s.title}: ${s.summary}`).join(' | ') ||
      source.interactiveLesson?.openingScreen?.subtitle ||
      source.title,
    pageCountEstimate: source.sourceFile?.pageCount || 1,
    unreadablePages: [],
    unreadablePagesReport: '',
    extractedObjectives,
    mainIdeas,
    concepts,
    examples: (plan?.realLifeApplications || []).map((text) => ({
      text,
      pageRef: '1',
      origin: 'source' as const,
    })),
    sourceQuestions,
    quotes,
    suggestedObjectives: (plan?.objectives || []).map((o) => o.text),
    sourceVerificationNote:
      'تم استخراج بنية الدرس من التحضير السابق لتكييفه لمستوى ومدة جديدة مع الحفاظ على صحة النصوص والمفاهيم.',
  };
}

/**
 * Mode 1: Instant Duplicate + Proportional Timing Re-balance.
 * Runs locally in milliseconds with zero API cost and works offline or in Demo mode.
 */
export function buildInstantlyAdaptedProject(
  source: LessonProject,
  params: AdaptLessonParams,
  ownerId: string
): LessonProject {
  const cloned = deepClone(source);
  const newDuration = Math.min(240, Math.max(10, Math.round(params.durationMinutes || source.durationMinutes || 35)));
  const cleanBaseTitle = stripAdaptedTitleSuffix(source.title);
  const newTitle = stripAdaptedTitleSuffix(params.title.trim()) || cleanBaseTitle;
  const isDemo = ownerId === 'demo';
  const newId = isDemo ? `demo_adapted_${Date.now()}_${Math.random().toString(36).slice(2, 6)}` : generateProjectId();

  // Rescale lessonPlan timings & official prep sheet metadata
  if (cloned.lessonPlan) {
    if (cloned.lessonPlan.warmUp) {
      const ratio = source.durationMinutes > 0 ? newDuration / source.durationMinutes : 1;
      const scaledWarmup = Math.round((cloned.lessonPlan.warmUp.minutes || 5) * ratio);
      cloned.lessonPlan.warmUp.minutes = Math.max(2, Math.min(Math.floor(newDuration * 0.25), scaledWarmup));
    }

    if (Array.isArray(cloned.lessonPlan.timeline) && cloned.lessonPlan.timeline.length > 0) {
      const scaledTimeline = rescaleDurations(
        cloned.lessonPlan.timeline.map((t) => t.minutes || 5),
        newDuration
      );
      cloned.lessonPlan.timeline = cloned.lessonPlan.timeline.map((block, idx) => ({
        ...block,
        minutes: scaledTimeline[idx],
      }));
    }

    if (cloned.lessonPlan.officialPrepForm) {
      const form = cloned.lessonPlan.officialPrepForm;
      form.lessonTitle = newTitle;
      form.grade = params.grade || form.grade;
      form.durationMinutes = newDuration;
      form.date = getTodayIsoDate();

      if (Array.isArray(form.rows) && form.rows.length > 0) {
        const scaledRows = rescaleDurations(
          form.rows.map((r) => r.minutes || 5),
          newDuration
        );
        form.rows = form.rows.map((row, idx) => ({
          ...row,
          minutes: scaledRows[idx],
        }));
      }
    }
  }

  // Sync interactive lesson opening screen
  if (cloned.interactiveLesson?.openingScreen) {
    cloned.interactiveLesson.openingScreen.estimatedMinutes = newDuration;
    if (cloned.interactiveLesson.openingScreen.headline === source.title) {
      cloned.interactiveLesson.openingScreen.headline = newTitle;
    }
  }

  // Sync presentation cover slide title/subtitle when applicable
  if (cloned.presentation?.slides && cloned.presentation.slides.length > 0) {
    const cover = cloned.presentation.slides[0];
    if (cover.layout === 'cover' || cover.slideRole === 'cover' || cover.slideNumber === 1) {
      if (cover.title === source.title) {
        cover.title = newTitle;
      }
      if (cover.subtitle && source.grade && cover.subtitle.includes(source.grade) && params.grade) {
        cover.subtitle = cover.subtitle.replace(source.grade, params.grade);
      }
    }
  }

  // Update quality audit timing record
  if (cloned.qualityAudit) {
    cloned.qualityAudit = {
      ...cloned.qualityAudit,
      totalPlannedMinutes: newDuration,
      timingValid: true,
      checkedAt: new Date().toISOString(),
    };
  }

  // Clean sharing & revision metadata
  delete cloned.shareToken;

  return {
    ...cloned,
    id: newId,
    ownerId,
    title: newTitle,
    stage: params.stage,
    grade: params.grade,
    semester: params.semester,
    durationMinutes: newDuration,
    studentLevel: params.studentLevel || cloned.studentLevel,
    teachingStyle: params.teachingStyle || cloned.teachingStyle,
    status: 'ready',
    isShared: false,
    revisionCount: 1,
    isDemoSample: isDemo,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Mode 2: AI Smart Adapt.
 * Reuses the existing lesson's extracted analysis (zero re-upload) and regenerates
 * the lesson plan, slides, interactive activities, and question bank tailored to the new stage/grade/duration/level.
 */
export async function buildAiAdaptedProject(
  source: LessonProject,
  params: AdaptLessonParams,
  ownerId: string
): Promise<LessonProject> {
  const newDuration = Math.min(240, Math.max(10, Math.round(params.durationMinutes || source.durationMinutes || 35)));
  const newSlides = Math.min(40, Math.max(4, Math.round(params.requestedSlides || source.requestedSlides || 10)));
  const cleanBaseTitle = stripAdaptedTitleSuffix(source.title);
  const newTitle = stripAdaptedTitleSuffix(params.title.trim()) || cleanBaseTitle;
  const analysis = buildReusableSourceAnalysis(source, params);

  const adaptationDirective = [
    `[تكييف درس مُحضّر سابقًا — Adaptation Directive]`,
    `الدرس الأصلي كان موجّهًا لـ: ${source.stage || '—'} / ${source.grade || '—'} (مدة ${source.durationMinutes} دقيقة، مستوى الطلبة: ${source.studentLevel || 'متوسط'}).`,
    `المطلوب الآن إعادة تكييف خطة الدرس، استمارة التحضير، الأنشطة، الشرائح، وبنك الأسئلة بدقة لتناسب:`,
    `- المرحلة: ${params.stage}`,
    `- الصف: ${params.grade}`,
    `- الفصل الدراسي: ${params.semester}`,
    `- مدة الحصة الجديدة: ${newDuration} دقيقة (يجب أن يتطابق مجموع الدقائق بدقة مع ${newDuration} دقيقة).`,
    `- مستوى الطلبة المستهدف: ${params.studentLevel}`,
    `- أسلوب التدريس: ${params.teachingStyle}`,
    `مع الحفاظ التام على أمانة النصوص الشرعية والمفاهيم الأساسية المستخرجة من المصدر.`,
    params.adaptationNote?.trim() ? `ملاحظات المعلم الإضافية للتكييف: ${params.adaptationNote.trim()}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const form: NewProjectFormInput = {
    title: newTitle,
    subject: source.subject || 'التربية الدينية',
    stage: params.stage,
    grade: params.grade,
    semester: params.semester,
    durationMinutes: newDuration,
    studentLevel: params.studentLevel || 'متوسط',
    language: source.language || 'ar',
    lessonType: source.lessonType || 'درس نظري تفاعلي',
    requestedSlides: newSlides,
    interactivityLevel: source.interactivityLevel || 'متوسط',
    teachingStyle: params.teachingStyle || source.teachingStyle || 'التعلم النشط',
    rawTextNotes: adaptationDirective,
  };

  const pkg = await apiGeneratePackage(form, analysis);

  return {
    id: generateProjectId(),
    ownerId,
    title: newTitle,
    subject: form.subject,
    stage: form.stage,
    grade: form.grade,
    semester: form.semester,
    durationMinutes: form.durationMinutes,
    studentLevel: form.studentLevel,
    language: form.language,
    lessonType: form.lessonType,
    requestedSlides: pkg.presentation?.slides?.length || form.requestedSlides,
    interactivityLevel: form.interactivityLevel,
    teachingStyle: form.teachingStyle,
    status: 'ready',
    sourceFile: source.sourceFile ? deepClone(source.sourceFile) : undefined,
    analysis,
    lessonPlan: pkg.lessonPlan,
    interactiveLesson: pkg.interactiveLesson,
    presentation: pkg.presentation,
    questionBank: pkg.questionBank,
    designConfig: deepClone(source.designConfig),
    qualityAudit: pkg.qualityAudit,
    isShared: false,
    revisionCount: 1,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}
