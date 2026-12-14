import type {
  DesignConfig,
  EducationalGame,
  EducationalReel,
  ElectronicCompetition,
  InteractiveLesson,
  LessonExecutiveSummary,
  LessonPlan,
  LessonProject,
  LessonScheduleMeta,
  PresentationDeck,
  QuestionBankItem,
} from '../types/lesson';

export type LessonActivityActor = 'teacher' | 'ai';

export type LessonActivityComponentKey =
  | 'plan'
  | 'questions'
  | 'presentation'
  | 'interactive'
  | 'competition'
  | 'game'
  | 'reel'
  | 'metadata'
  | 'schedule'
  | 'summary'
  | 'sync'
  | 'restore';

export interface LessonActivityBeforeSnapshot {
  stage?: string;
  grade?: string;
  semester?: string;
  scheduledSession?: LessonScheduleMeta | undefined;
  executiveSummary?: LessonExecutiveSummary | undefined;
  lessonPlan?: LessonPlan;
  questionBank?: QuestionBankItem[];
  presentation?: PresentationDeck;
  interactiveLesson?: InteractiveLesson;
  electronicCompetition?: ElectronicCompetition;
  educationalGame?: EducationalGame;
  educationalReel?: EducationalReel;
  designConfig?: DesignConfig;
}

export interface LessonActivityEntry {
  id: string;
  projectId: string;
  component: LessonActivityComponentKey;
  actor?: LessonActivityActor;
  projectTitle?: string;
  projectSubject?: string;
  impactLevel?: 'major' | 'minor';
  actionLabelAr: string;
  actionLabelEn: string;
  detailsAr?: string;
  detailsEn?: string;
  createdAt: string;
  undone?: boolean;
  undoneAt?: string;
  partiallyRevertedKeys?: string[];
  synthetic?: boolean;
  beforeState: LessonActivityBeforeSnapshot;
}

export interface PartialRollbackSection {
  key: string;
  labelAr: string;
  labelEn: string;
  previewAr: string;
  previewEn: string;
  alreadyReverted: boolean;
}

export interface CrossLessonChangelogItem extends LessonActivityEntry {
  resolvedActor: LessonActivityActor;
  resolvedProjectTitle: string;
  resolvedProjectSubject: string;
  restorableSections: PartialRollbackSection[];
}

const STORAGE_PREFIX = 'smart_teacher_lesson_activity_log_v1_';
const MAX_ENTRIES_PER_PROJECT = 30;
const COALESCE_WINDOW_MS = 4500;

const AI_ACTION_PATTERN =
  /الذكاء الاصطناعي|ذكاء اصطناعي|AI|توليد|إعادة توليد|إعادة صياغة|ملخص تنفيذي|ملاحظة صوتية|تسجيل صوتي|مزامنة|المخطط السنوي|توزيع تلقائي|توسيع|تحويل صوتي|sync|regenerat|generat|voice note|executive summary|smart planner/i;

function getStorageKey(projectId: string): string {
  return `${STORAGE_PREFIX}${projectId.trim() || 'default'}`;
}

function safeClone<T>(val: T): T {
  if (val === undefined || val === null) return val;
  try {
    return JSON.parse(JSON.stringify(val)) as T;
  } catch {
    return val;
  }
}

function stableEquals(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a && !b) return true;
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

function parseProjectTimestampIso(raw: unknown): string {
  if (!raw) return new Date(0).toISOString();
  if (typeof raw === 'string') {
    const parsed = Date.parse(raw);
    return Number.isNaN(parsed) ? new Date(0).toISOString() : new Date(parsed).toISOString();
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return new Date(raw).toISOString();
  }
  if (typeof raw === 'object' && raw !== null) {
    const maybeTs = raw as { toDate?: () => Date; seconds?: number };
    if (typeof maybeTs.toDate === 'function') {
      try {
        return maybeTs.toDate().toISOString();
      } catch {
        return new Date(0).toISOString();
      }
    }
    if (typeof maybeTs.seconds === 'number') {
      return new Date(maybeTs.seconds * 1000).toISOString();
    }
  }
  return new Date(0).toISOString();
}

export function inferActivityActor(
  entryOrLabel?: Pick<LessonActivityEntry, 'actor' | 'component' | 'actionLabelAr' | 'actionLabelEn' | 'detailsAr'> | string
): LessonActivityActor {
  if (!entryOrLabel) return 'teacher';
  if (typeof entryOrLabel === 'string') {
    return AI_ACTION_PATTERN.test(entryOrLabel) ? 'ai' : 'teacher';
  }
  if (entryOrLabel.actor === 'ai' || entryOrLabel.actor === 'teacher') {
    return entryOrLabel.actor;
  }
  if (entryOrLabel.component === 'sync' || entryOrLabel.component === 'summary') {
    return 'ai';
  }
  const combined = `${entryOrLabel.actionLabelAr || ''} ${entryOrLabel.actionLabelEn || ''} ${entryOrLabel.detailsAr || ''}`;
  return AI_ACTION_PATTERN.test(combined) ? 'ai' : 'teacher';
}

export function loadLessonActivityLog(projectId: string): LessonActivityEntry[] {
  if (typeof window === 'undefined' || !projectId) return [];
  try {
    const raw = window.localStorage.getItem(getStorageKey(projectId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is LessonActivityEntry =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        typeof item.component === 'string' &&
        typeof item.actionLabelAr === 'string' &&
        typeof item.createdAt === 'string' &&
        Boolean(item.beforeState)
    );
  } catch {
    return [];
  }
}

function saveLessonActivityLog(projectId: string, entries: LessonActivityEntry[]): void {
  if (typeof window === 'undefined' || !projectId) return;
  const trimmed = entries.slice(0, MAX_ENTRIES_PER_PROJECT);
  try {
    window.localStorage.setItem(getStorageKey(projectId), JSON.stringify(trimmed));
  } catch {
    // If storage quota is tight (e.g., large slide images), prune oldest entries and retry
    try {
      window.localStorage.setItem(getStorageKey(projectId), JSON.stringify(trimmed.slice(0, 8)));
    } catch {
      // Ignore storage failures gracefully
    }
  }
}

export function clearLessonActivityLog(projectId: string): LessonActivityEntry[] {
  if (typeof window !== 'undefined' && projectId) {
    try {
      window.localStorage.removeItem(getStorageKey(projectId));
    } catch {
      // Ignore
    }
  }
  return [];
}

function countInteractiveQuestions(il?: InteractiveLesson): number {
  if (!il) return 0;
  return (
    (il.mcqQuestions?.length || 0) +
    (il.trueFalseQuestions?.length || 0) +
    (il.fillBlankQuestions?.length || 0)
  );
}

interface DetectedDiff {
  component: LessonActivityComponentKey;
  actor: LessonActivityActor;
  impactLevel: 'major' | 'minor';
  actionLabelAr: string;
  actionLabelEn: string;
  detailsAr?: string;
  detailsEn?: string;
  beforeState: LessonActivityBeforeSnapshot;
}

export function detectProjectEditActivity(
  prev: LessonProject,
  next: LessonProject,
  customLabel?: string,
  explicitActor?: LessonActivityActor
): DetectedDiff | null {
  const planChanged = !stableEquals(prev.lessonPlan, next.lessonPlan);
  const bankChanged = !stableEquals(prev.questionBank, next.questionBank);
  const presChanged = !stableEquals(prev.presentation, next.presentation);
  const designChanged = !stableEquals(prev.designConfig, next.designConfig);
  const interactiveChanged = !stableEquals(prev.interactiveLesson, next.interactiveLesson);
  const compChanged = !stableEquals(prev.electronicCompetition, next.electronicCompetition);
  const gameChanged = !stableEquals(prev.educationalGame, next.educationalGame);
  const reelChanged = !stableEquals(prev.educationalReel, next.educationalReel);
  const scheduleChanged = !stableEquals(prev.scheduledSession, next.scheduledSession);
  const summaryChanged = !stableEquals(prev.analysis?.executiveSummary, next.analysis?.executiveSummary);
  const metaChanged =
    (prev.stage || '') !== (next.stage || '') ||
    (prev.grade || '') !== (next.grade || '') ||
    (prev.semester || '') !== (next.semester || '');

  const changedCount =
    Number(planChanged) +
    Number(bankChanged) +
    Number(presChanged || designChanged) +
    Number(interactiveChanged) +
    Number(compChanged) +
    Number(gameChanged) +
    Number(reelChanged) +
    Number(scheduleChanged) +
    Number(summaryChanged) +
    Number(metaChanged);

  if (changedCount === 0) return null;

  const beforeState: LessonActivityBeforeSnapshot = {};
  if (planChanged) beforeState.lessonPlan = safeClone(prev.lessonPlan);
  if (bankChanged) beforeState.questionBank = safeClone(prev.questionBank);
  if (presChanged) beforeState.presentation = safeClone(prev.presentation);
  if (designChanged) beforeState.designConfig = safeClone(prev.designConfig);
  if (interactiveChanged) beforeState.interactiveLesson = safeClone(prev.interactiveLesson);
  if (compChanged) beforeState.electronicCompetition = safeClone(prev.electronicCompetition);
  if (gameChanged) beforeState.educationalGame = safeClone(prev.educationalGame);
  if (reelChanged) beforeState.educationalReel = safeClone(prev.educationalReel);
  if (scheduleChanged) beforeState.scheduledSession = safeClone(prev.scheduledSession);
  if (summaryChanged) beforeState.executiveSummary = safeClone(prev.analysis?.executiveSummary);
  if (metaChanged) {
    beforeState.stage = prev.stage;
    beforeState.grade = prev.grade;
    beforeState.semester = prev.semester;
  }

  const inferredActor: LessonActivityActor =
    explicitActor || (customLabel && AI_ACTION_PATTERN.test(customLabel) ? 'ai' : 'teacher');

  // Multi-module sync (e.g., Sync Outputs from Approved Lesson Plan)
  if ((presChanged && interactiveChanged) || (customLabel && /مزامنة|sync/i.test(customLabel))) {
    return {
      component: 'sync',
      actor: explicitActor || 'ai',
      impactLevel: 'major',
      actionLabelAr: customLabel || 'مزامنة العرض والدرس التفاعلي مع الخطة',
      actionLabelEn: customLabel || 'Synced deck & interactive lesson with plan',
      detailsAr: 'تم تحديث الشرائح والدرس التفاعلي من الخطة المعتمدة',
      detailsEn: 'Presentation slides and interactive activities updated from lesson plan',
      beforeState,
    };
  }

  if (summaryChanged && changedCount === 1) {
    return {
      component: 'summary',
      actor: explicitActor || 'ai',
      impactLevel: 'major',
      actionLabelAr: customLabel || 'توليد أو تحديث الملخص التنفيذي الذكي',
      actionLabelEn: customLabel || 'Generated or updated smart executive summary',
      detailsAr: next.analysis?.executiveSummary?.headline || 'تحديث الملخص التنفيذي السريع للدرس',
      detailsEn: next.analysis?.executiveSummary?.headline || 'Updated lesson executive summary',
      beforeState,
    };
  }

  if (scheduleChanged && changedCount === 1) {
    const nextDate = next.scheduledSession?.date;
    const nextTime = next.scheduledSession?.time;
    return {
      component: 'schedule',
      actor: inferredActor,
      impactLevel: 'major',
      actionLabelAr:
        customLabel ||
        (nextDate ? 'جدولة موعد الحصة في التقويم' : 'إزالة موعد الحصة من التقويم'),
      actionLabelEn:
        customLabel ||
        (nextDate ? 'Scheduled lesson on calendar' : 'Removed lesson from calendar'),
      detailsAr: nextDate
        ? `الموعد الجديد: ${nextDate}${nextTime ? ` · ${nextTime}` : ''}`
        : 'أصبحت الحصة غير مجدولة',
      detailsEn: nextDate
        ? `Scheduled for ${nextDate}${nextTime ? ` · ${nextTime}` : ''}`
        : 'Lesson is now unscheduled',
      beforeState,
    };
  }

  if (planChanged) {
    const prevRows = prev.lessonPlan?.officialPrepForm?.rows?.length || 0;
    const nextRows = next.lessonPlan?.officialPrepForm?.rows?.length || 0;
    const prevObj = prev.lessonPlan?.objectives?.length || 0;
    const nextObj = next.lessonPlan?.objectives?.length || 0;
    const prevNotes = prev.lessonPlan?.officialPrepForm?.teacherNotes?.length || 0;
    const nextNotes = next.lessonPlan?.officialPrepForm?.teacherNotes?.length || 0;

    let detailsAr = 'تحديث حقول ومحتوى خطة التحضير الرسمية';
    let detailsEn = 'Updated official lesson preparation fields';
    if (nextNotes > prevNotes) {
      detailsAr = `إضافة ملاحظة إلى قسم ملاحظات المعلم (الإجمالي ${nextNotes})`;
      detailsEn = `Added teacher note (total ${nextNotes})`;
    } else if (nextRows > prevRows) {
      detailsAr = `إضافة صف جديد في جدول التحضير (الإجمالي ${nextRows})`;
      detailsEn = `Added preparation row (total ${nextRows})`;
    } else if (nextRows < prevRows) {
      detailsAr = `حذف صف من جدول التحضير (المتبقي ${nextRows})`;
      detailsEn = `Removed preparation row (${nextRows} left)`;
    } else if (nextObj !== prevObj) {
      detailsAr = `تعديل أهداف الدرس (${nextObj} أهداف)`;
      detailsEn = `Updated lesson objectives (${nextObj})`;
    } else if (!stableEquals(prev.lessonPlan?.homework, next.lessonPlan?.homework)) {
      detailsAr = 'تعديل الواجب المنزلي أو التقويم';
      detailsEn = 'Edited homework or evaluation section';
    }
    return {
      component: 'plan',
      actor: inferredActor,
      impactLevel: 'major',
      actionLabelAr: customLabel || 'تعديل خطة التحضير المعتمدة',
      actionLabelEn: customLabel || 'Edited Lesson Plan',
      detailsAr,
      detailsEn,
      beforeState,
    };
  }

  if (bankChanged) {
    const prevLen = prev.questionBank?.length || 0;
    const nextLen = next.questionBank?.length || 0;
    if (nextLen > prevLen) {
      const diff = nextLen - prevLen;
      return {
        component: 'questions',
        actor: inferredActor,
        impactLevel: 'major',
        actionLabelAr:
          customLabel ||
          (diff === 1 ? 'إضافة سؤال إلى بنك الأسئلة' : `إضافة ${diff} أسئلة إلى بنك الأسئلة`),
        actionLabelEn:
          customLabel ||
          (diff === 1 ? 'Added question to Question Bank' : `Added ${diff} questions to Question Bank`),
        detailsAr: `إجمالي الأسئلة في البنك: ${nextLen}`,
        detailsEn: `Total bank questions: ${nextLen}`,
        beforeState,
      };
    }
    if (nextLen < prevLen) {
      return {
        component: 'questions',
        actor: inferredActor,
        impactLevel: 'major',
        actionLabelAr: customLabel || 'حذف سؤال من بنك الأسئلة',
        actionLabelEn: customLabel || 'Removed question from Question Bank',
        detailsAr: `المتبقي في البنك: ${nextLen} سؤال`,
        detailsEn: `Remaining questions: ${nextLen}`,
        beforeState,
      };
    }
    return {
      component: 'questions',
      actor: inferredActor,
      impactLevel: 'major',
      actionLabelAr: customLabel || 'تعديل أسئلة في بنك الأسئلة',
      actionLabelEn: customLabel || 'Edited Question Bank items',
      detailsAr: `تحديث صياغة أو إجابة ضمن ${nextLen} سؤال`,
      detailsEn: `Updated item content across ${nextLen} questions`,
      beforeState,
    };
  }

  if (compChanged) {
    const prevQ = prev.electronicCompetition?.questions?.length || 0;
    const nextQ = next.electronicCompetition?.questions?.length || 0;
    let actionLabelAr = customLabel || 'تعديل المسابقة الإلكترونية';
    let actionLabelEn = customLabel || 'Updated Electronic Competition';
    let detailsAr = 'تحديث إعدادات أو محتوى المسابقة';
    let detailsEn = 'Updated competition settings or content';
    if (!customLabel && nextQ > prevQ) {
      actionLabelAr = 'إضافة سؤال إلى المسابقة الإلكترونية';
      actionLabelEn = 'Added question to Electronic Competition';
      detailsAr = `أصبح عدد أسئلة المسابقة ${nextQ}`;
      detailsEn = `Competition now has ${nextQ} questions`;
    } else if (!customLabel && nextQ < prevQ) {
      actionLabelAr = 'حذف سؤال من المسابقة الإلكترونية';
      actionLabelEn = 'Removed question from Electronic Competition';
      detailsAr = `المتبقي ${nextQ} سؤال`;
      detailsEn = `${nextQ} questions remaining`;
    }
    return {
      component: 'competition',
      actor: inferredActor,
      impactLevel: 'major',
      actionLabelAr,
      actionLabelEn,
      detailsAr,
      detailsEn,
      beforeState,
    };
  }

  if (interactiveChanged) {
    const prevQ = countInteractiveQuestions(prev.interactiveLesson);
    const nextQ = countInteractiveQuestions(next.interactiveLesson);
    const prevStages = prev.interactiveLesson?.stages?.length || 0;
    const nextStages = next.interactiveLesson?.stages?.length || 0;
    const prevCards = prev.interactiveLesson?.flashcards?.length || 0;
    const nextCards = next.interactiveLesson?.flashcards?.length || 0;
    let actionLabelAr = customLabel || 'تعديل الدرس التفاعلي';
    let actionLabelEn = customLabel || 'Updated Interactive Lesson';
    let detailsAr = 'تحديث مراحل أو أنشطة الدرس التفاعلي';
    let detailsEn = 'Updated interactive stages or activities';
    if (!customLabel && nextQ > prevQ) {
      actionLabelAr = 'إضافة سؤال في الدرس التفاعلي';
      actionLabelEn = 'Added question to Interactive Lesson';
      detailsAr = `إجمالي الأسئلة التفاعلية: ${nextQ}`;
      detailsEn = `Total interactive questions: ${nextQ}`;
    } else if (!customLabel && nextQ < prevQ) {
      actionLabelAr = 'حذف سؤال من الدرس التفاعلي';
      actionLabelEn = 'Removed question from Interactive Lesson';
      detailsAr = `المتبقي: ${nextQ} سؤال`;
      detailsEn = `Remaining: ${nextQ} questions`;
    } else if (!customLabel && nextStages > prevStages) {
      actionLabelAr = 'إضافة شريحة/مرحلة في الدرس التفاعلي';
      actionLabelEn = 'Added stage to Interactive Lesson';
      detailsAr = `إجمالي المراحل: ${nextStages}`;
      detailsEn = `Total stages: ${nextStages}`;
    } else if (!customLabel && nextCards !== prevCards) {
      actionLabelAr = nextCards > prevCards ? 'إضافة بطاقة تعليمية' : 'حذف بطاقة تعليمية';
      actionLabelEn = nextCards > prevCards ? 'Added flashcard' : 'Removed flashcard';
      detailsAr = `عدد البطاقات: ${nextCards}`;
      detailsEn = `Flashcards: ${nextCards}`;
    }
    return {
      component: 'interactive',
      actor: inferredActor,
      impactLevel: 'major',
      actionLabelAr,
      actionLabelEn,
      detailsAr,
      detailsEn,
      beforeState,
    };
  }

  if (presChanged || designChanged) {
    const prevSlides = prev.presentation?.slides?.length || 0;
    const nextSlides = next.presentation?.slides?.length || 0;
    if (designChanged && !presChanged) {
      return {
        component: 'presentation',
        actor: inferredActor,
        impactLevel: 'minor',
        actionLabelAr: customLabel || 'تغيير قالب وتصميم العرض التقديمي',
        actionLabelEn: customLabel || 'Changed presentation theme & design',
        detailsAr: `القالب المختار: ${next.designConfig?.templateId || ''}`,
        detailsEn: `Selected theme: ${next.designConfig?.templateId || ''}`,
        beforeState,
      };
    }
    if (!customLabel && nextSlides > prevSlides) {
      return {
        component: 'presentation',
        actor: inferredActor,
        impactLevel: 'major',
        actionLabelAr: 'إضافة شريحة إلى عرض PowerPoint',
        actionLabelEn: 'Added slide to PowerPoint deck',
        detailsAr: `إجمالي الشرائح: ${nextSlides}`,
        detailsEn: `Total slides: ${nextSlides}`,
        beforeState,
      };
    }
    if (!customLabel && nextSlides < prevSlides) {
      return {
        component: 'presentation',
        actor: inferredActor,
        impactLevel: 'major',
        actionLabelAr: 'حذف شريحة من عرض PowerPoint',
        actionLabelEn: 'Removed slide from PowerPoint deck',
        detailsAr: `الشرائح المتبقية: ${nextSlides}`,
        detailsEn: `Remaining slides: ${nextSlides}`,
        beforeState,
      };
    }
    return {
      component: 'presentation',
      actor: inferredActor,
      impactLevel: 'major',
      actionLabelAr: customLabel || 'تعديل محتوى شرائح PowerPoint',
      actionLabelEn: customLabel || 'Edited PowerPoint slide content',
      detailsAr: `عرض مكوّن من ${nextSlides} شريحة`,
      detailsEn: `${nextSlides}-slide presentation`,
      beforeState,
    };
  }

  if (gameChanged) {
    return {
      component: 'game',
      actor: inferredActor,
      impactLevel: 'major',
      actionLabelAr: customLabel || 'تعديل إعدادات أو أسئلة الألعاب التفاعلية',
      actionLabelEn: customLabel || 'Updated Interactive Game Hub',
      detailsAr: 'تحديث بيانات اللعبة التربوية للدرس',
      detailsEn: 'Updated interactive game activities',
      beforeState,
    };
  }

  if (reelChanged) {
    const scenes = next.educationalReel?.scenes?.length || 0;
    return {
      component: 'reel',
      actor: inferredActor,
      impactLevel: 'major',
      actionLabelAr: customLabel || 'تعديل مشاهد فيديو الريلز التربوي',
      actionLabelEn: customLabel || 'Updated Educational Reel scenes',
      detailsAr: `عدد المشاهد: ${scenes}`,
      detailsEn: `${scenes} scenes`,
      beforeState,
    };
  }

  return {
    component: 'metadata',
    actor: inferredActor,
    impactLevel: 'minor',
    actionLabelAr: customLabel || 'تحديث تصنيف المرحلة أو الصف أو الفصل',
    actionLabelEn: customLabel || 'Updated Stage, Grade, or Term',
    detailsAr: [next.stage, next.grade, next.semester].filter(Boolean).join(' · '),
    detailsEn: [next.stage, next.grade, next.semester].filter(Boolean).join(' · '),
    beforeState,
  };
}

export function recordLessonActivityFromDiff(
  prev: LessonProject,
  next: LessonProject,
  customLabel?: string,
  explicitActor?: LessonActivityActor
): LessonActivityEntry[] {
  const existing = loadLessonActivityLog(next.id);
  const detected = detectProjectEditActivity(prev, next, customLabel, explicitActor);
  if (!detected) return existing;

  const now = Date.now();
  const latest = existing[0];
  if (
    latest &&
    !latest.undone &&
    latest.component === detected.component &&
    inferActivityActor(latest) === detected.actor &&
    latest.actionLabelAr === detected.actionLabelAr &&
    now - new Date(latest.createdAt).getTime() <= COALESCE_WINDOW_MS
  ) {
    const updatedLatest: LessonActivityEntry = {
      ...latest,
      actor: detected.actor,
      projectTitle: next.title,
      projectSubject: next.subject,
      impactLevel: detected.impactLevel,
      detailsAr: detected.detailsAr || latest.detailsAr,
      detailsEn: detected.detailsEn || latest.detailsEn,
      createdAt: new Date(now).toISOString(),
    };
    const nextList = [updatedLatest, ...existing.slice(1)];
    saveLessonActivityLog(next.id, nextList);
    return nextList;
  }

  const entry: LessonActivityEntry = {
    id: `act_${now}_${Math.random().toString(36).slice(2, 6)}`,
    projectId: next.id,
    projectTitle: next.title,
    projectSubject: next.subject,
    component: detected.component,
    actor: detected.actor,
    impactLevel: detected.impactLevel,
    actionLabelAr: detected.actionLabelAr,
    actionLabelEn: detected.actionLabelEn,
    detailsAr: detected.detailsAr,
    detailsEn: detected.detailsEn,
    createdAt: new Date(now).toISOString(),
    undone: false,
    beforeState: detected.beforeState,
  };

  const nextList = [entry, ...existing].slice(0, MAX_ENTRIES_PER_PROJECT);
  saveLessonActivityLog(next.id, nextList);
  return nextList;
}

export interface ExplicitLessonChangeInput {
  project: LessonProject;
  component: LessonActivityComponentKey;
  actor: LessonActivityActor;
  actionLabelAr: string;
  actionLabelEn: string;
  detailsAr?: string;
  detailsEn?: string;
  beforeState: LessonActivityBeforeSnapshot;
  impactLevel?: 'major' | 'minor';
}

export function recordExplicitLessonChange(
  input: ExplicitLessonChangeInput
): LessonActivityEntry[] {
  const existing = loadLessonActivityLog(input.project.id);
  const now = Date.now();
  const entry: LessonActivityEntry = {
    id: `act_${now}_${Math.random().toString(36).slice(2, 6)}`,
    projectId: input.project.id,
    projectTitle: input.project.title,
    projectSubject: input.project.subject,
    component: input.component,
    actor: input.actor,
    impactLevel: input.impactLevel || 'major',
    actionLabelAr: input.actionLabelAr,
    actionLabelEn: input.actionLabelEn,
    detailsAr: input.detailsAr,
    detailsEn: input.detailsEn,
    createdAt: new Date(now).toISOString(),
    undone: false,
    beforeState: safeClone(input.beforeState),
  };

  const nextList = [entry, ...existing].slice(0, MAX_ENTRIES_PER_PROJECT);
  saveLessonActivityLog(input.project.id, nextList);
  return nextList;
}

function getLessonPlanSubSections(
  prevPlan: LessonPlan,
  currPlan: LessonPlan | undefined,
  revertedSet: Set<string>
): PartialRollbackSection[] {
  if (!currPlan) {
    const rowCount = prevPlan.officialPrepForm?.rows?.length || 0;
    return [
      {
        key: 'lessonPlan:all',
        labelAr: 'خطة التحضير الكاملة',
        labelEn: 'Full Lesson Plan',
        previewAr: `استعادة خطة التحضير (${rowCount} صفوف)`,
        previewEn: `Restore full lesson plan (${rowCount} rows)`,
        alreadyReverted: revertedSet.has('lessonPlan:all'),
      },
    ];
  }

  const sections: PartialRollbackSection[] = [];

  // 1. Official Prep Rows
  if (!stableEquals(prevPlan.officialPrepForm?.rows, currPlan.officialPrepForm?.rows)) {
    const prevRows = prevPlan.officialPrepForm?.rows?.length || 0;
    const currRows = currPlan.officialPrepForm?.rows?.length || 0;
    sections.push({
      key: 'lessonPlan:rows',
      labelAr: 'جدول التحضير الرسمي',
      labelEn: 'Official Preparation Table',
      previewAr: `العودة إلى ${prevRows} صف (حاليًا ${currRows})`,
      previewEn: `Revert to ${prevRows} row(s) (currently ${currRows})`,
      alreadyReverted: revertedSet.has('lessonPlan:rows'),
    });
  }

  // 2. Teacher Notes
  if (
    !stableEquals(
      prevPlan.officialPrepForm?.teacherNotes,
      currPlan.officialPrepForm?.teacherNotes
    )
  ) {
    const prevNotes = prevPlan.officialPrepForm?.teacherNotes?.length || 0;
    const currNotes = currPlan.officialPrepForm?.teacherNotes?.length || 0;
    sections.push({
      key: 'lessonPlan:teacherNotes',
      labelAr: 'ملاحظات المعلم',
      labelEn: 'Teacher Notes',
      previewAr: `استعادة ${prevNotes} ملاحظة (حاليًا ${currNotes})`,
      previewEn: `Restore ${prevNotes} note(s) (currently ${currNotes})`,
      alreadyReverted: revertedSet.has('lessonPlan:teacherNotes'),
    });
  }

  // 3. Homework & Activities
  const hwDiff =
    !stableEquals(prevPlan.homework, currPlan.homework) ||
    !stableEquals(
      prevPlan.officialPrepForm?.homeworkActivities,
      currPlan.officialPrepForm?.homeworkActivities
    );
  if (hwDiff) {
    const prevHwCount = prevPlan.officialPrepForm?.homeworkActivities?.length || 0;
    sections.push({
      key: 'lessonPlan:homework',
      labelAr: 'الواجب المنزلي والأنشطة البيتية',
      labelEn: 'Homework & Home Activities',
      previewAr:
        prevHwCount > 0
          ? `استعادة ${prevHwCount} نشاط بيتي ونص الواجب السابق`
          : 'استعادة صياغة الواجب المنزلي السابقة',
      previewEn:
        prevHwCount > 0
          ? `Restore ${prevHwCount} home activity item(s) & homework`
          : 'Restore previous homework text',
      alreadyReverted: revertedSet.has('lessonPlan:homework'),
    });
  }

  // 4. Objectives
  if (!stableEquals(prevPlan.objectives, currPlan.objectives)) {
    const prevObj = prevPlan.objectives?.length || 0;
    const currObj = currPlan.objectives?.length || 0;
    sections.push({
      key: 'lessonPlan:objectives',
      labelAr: 'أهداف الدرس',
      labelEn: 'Lesson Objectives',
      previewAr: `استعادة ${prevObj} أهداف (حاليًا ${currObj})`,
      previewEn: `Restore ${prevObj} objective(s) (currently ${currObj})`,
      alreadyReverted: revertedSet.has('lessonPlan:objectives'),
    });
  }

  // 5. Core Stages, Warm-up, Strategies & Assessment
  const coreDiff =
    !stableEquals(prevPlan.warmUp, currPlan.warmUp) ||
    !stableEquals(prevPlan.priorKnowledge, currPlan.priorKnowledge) ||
    !stableEquals(prevPlan.contentStages, currPlan.contentStages) ||
    !stableEquals(prevPlan.strategies, currPlan.strategies) ||
    !stableEquals(prevPlan.activities, currPlan.activities) ||
    !stableEquals(prevPlan.formativeAssessment, currPlan.formativeAssessment) ||
    !stableEquals(prevPlan.summativeAssessment, currPlan.summativeAssessment) ||
    !stableEquals(prevPlan.realLifeApplications, currPlan.realLifeApplications) ||
    !stableEquals(prevPlan.criticalQuestions, currPlan.criticalQuestions);

  if (coreDiff) {
    sections.push({
      key: 'lessonPlan:core',
      labelAr: 'التمهيد ومراحل الشرح والأنشطة والتقويم',
      labelEn: 'Warm-up, Stages, Activities & Assessment',
      previewAr: `استعادة ${prevPlan.contentStages?.length || 0} مراحل و${prevPlan.activities?.length || 0} أنشطة`,
      previewEn: `Restore ${prevPlan.contentStages?.length || 0} stage(s) & ${prevPlan.activities?.length || 0} activity(ies)`,
      alreadyReverted: revertedSet.has('lessonPlan:core'),
    });
  }

  // Fallback when plan metadata/header changed or plan matches current snapshot
  if (sections.length === 0) {
    const prevRows = prevPlan.officialPrepForm?.rows?.length || 0;
    sections.push({
      key: 'lessonPlan:all',
      labelAr: 'خطة التحضير الكاملة',
      labelEn: 'Full Lesson Plan',
      previewAr: `نسخة سابقة (${prevRows} صفوف في جدول التحضير)`,
      previewEn: `Previous version (${prevRows} prep rows)`,
      alreadyReverted: revertedSet.has('lessonPlan:all'),
    });
  }

  return sections;
}

export function getRestorableSectionsForEntry(
  entry: LessonActivityEntry,
  currentProject?: LessonProject
): PartialRollbackSection[] {
  if (entry.synthetic) return [];
  const snap = entry.beforeState;
  if (!snap) return [];

  const revertedSet = new Set(entry.partiallyRevertedKeys || []);
  const sections: PartialRollbackSection[] = [];

  if ('lessonPlan' in snap) {
    if (snap.lessonPlan) {
      sections.push(
        ...getLessonPlanSubSections(snap.lessonPlan, currentProject?.lessonPlan, revertedSet)
      );
    } else {
      sections.push({
        key: 'lessonPlan:all',
        labelAr: 'خطة التحضير',
        labelEn: 'Lesson Plan',
        previewAr: 'إعادة الحالة إلى ما قبل إنشاء خطة التحضير',
        previewEn: 'Revert to state before lesson plan creation',
        alreadyReverted: revertedSet.has('lessonPlan:all'),
      });
    }
  }

  if ('questionBank' in snap) {
    const prevCount = snap.questionBank?.length || 0;
    sections.push({
      key: 'questionBank',
      labelAr: 'بنك الأسئلة',
      labelEn: 'Question Bank',
      previewAr: `استعادة النسخة السابقة (${prevCount} سؤال)`,
      previewEn: `Restore previous version (${prevCount} questions)`,
      alreadyReverted: revertedSet.has('questionBank'),
    });
  }

  if ('presentation' in snap) {
    const prevSlides = snap.presentation?.slides?.length || 0;
    sections.push({
      key: 'presentation',
      labelAr: 'شرائح العرض التقديمي',
      labelEn: 'Presentation Slides',
      previewAr:
        prevSlides > 0
          ? `استعادة العرض السابق (${prevSlides} شريحة)`
          : 'إعادة حالة العرض إلى ما قبل التوليد',
      previewEn:
        prevSlides > 0
          ? `Restore previous deck (${prevSlides} slides)`
          : 'Revert presentation to pre-generation state',
      alreadyReverted: revertedSet.has('presentation'),
    });
  }

  if ('designConfig' in snap && snap.designConfig) {
    sections.push({
      key: 'designConfig',
      labelAr: 'قالب وتصميم العرض',
      labelEn: 'Presentation Theme & Design',
      previewAr: `استعادة القالب (${snap.designConfig.templateId || 'الافتراضي'})`,
      previewEn: `Restore theme (${snap.designConfig.templateId || 'default'})`,
      alreadyReverted: revertedSet.has('designConfig'),
    });
  }

  if ('interactiveLesson' in snap) {
    const prevQ = countInteractiveQuestions(snap.interactiveLesson);
    const prevCards = snap.interactiveLesson?.flashcards?.length || 0;
    sections.push({
      key: 'interactiveLesson',
      labelAr: 'الدرس التفاعلي والبطاقات',
      labelEn: 'Interactive Lesson & Flashcards',
      previewAr: snap.interactiveLesson
        ? `استعادة (${prevQ} سؤال · ${prevCards} بطاقة)`
        : 'إعادة الدرس التفاعلي لحالته السابقة',
      previewEn: snap.interactiveLesson
        ? `Restore (${prevQ} questions · ${prevCards} flashcards)`
        : 'Revert interactive lesson to prior state',
      alreadyReverted: revertedSet.has('interactiveLesson'),
    });
  }

  if ('electronicCompetition' in snap) {
    const prevQ = snap.electronicCompetition?.questions?.length || 0;
    sections.push({
      key: 'electronicCompetition',
      labelAr: 'المسابقة الإلكترونية',
      labelEn: 'Electronic Competition',
      previewAr: snap.electronicCompetition
        ? `استعادة المسابقة السابقة (${prevQ} سؤال)`
        : 'إزالة المسابقة المولّدة مؤخرًا',
      previewEn: snap.electronicCompetition
        ? `Restore previous competition (${prevQ} questions)`
        : 'Remove newly generated competition',
      alreadyReverted: revertedSet.has('electronicCompetition'),
    });
  }

  if ('educationalGame' in snap) {
    sections.push({
      key: 'educationalGame',
      labelAr: 'الألعاب التعليمية التفاعلية',
      labelEn: 'Educational Games',
      previewAr: snap.educationalGame
        ? 'استعادة بيانات اللعبة السابقة'
        : 'إزالة اللعبة المولّدة مؤخرًا',
      previewEn: snap.educationalGame
        ? 'Restore previous game configuration'
        : 'Remove newly generated game',
      alreadyReverted: revertedSet.has('educationalGame'),
    });
  }

  if ('educationalReel' in snap) {
    const prevScenes = snap.educationalReel?.scenes?.length || 0;
    sections.push({
      key: 'educationalReel',
      labelAr: 'فيديو الريلز التربوي',
      labelEn: 'Educational Reel',
      previewAr: snap.educationalReel
        ? `استعادة المشاهد السابقة (${prevScenes} مشاهد)`
        : 'إزالة سيناريو الريلز المولّد مؤخرًا',
      previewEn: snap.educationalReel
        ? `Restore previous scenes (${prevScenes} scenes)`
        : 'Remove newly generated reel',
      alreadyReverted: revertedSet.has('educationalReel'),
    });
  }

  if ('scheduledSession' in snap) {
    const prevDate = snap.scheduledSession?.date;
    const prevTime = snap.scheduledSession?.time;
    sections.push({
      key: 'scheduledSession',
      labelAr: 'موعد الجدولة في التقويم',
      labelEn: 'Calendar Schedule',
      previewAr: prevDate
        ? `استعادة الموعد السابق: ${prevDate}${prevTime ? ` · ${prevTime}` : ''}`
        : 'إعادة الحصة إلى حالة «غير مجدولة»',
      previewEn: prevDate
        ? `Restore previous date: ${prevDate}${prevTime ? ` · ${prevTime}` : ''}`
        : 'Revert lesson back to unscheduled',
      alreadyReverted: revertedSet.has('scheduledSession'),
    });
  }

  if ('executiveSummary' in snap) {
    sections.push({
      key: 'executiveSummary',
      labelAr: 'الملخص التنفيذي الذكي',
      labelEn: 'Smart Executive Summary',
      previewAr: snap.executiveSummary?.headline
        ? `استعادة الملخص السابق: ${snap.executiveSummary.headline.slice(0, 48)}`
        : 'إزالة الملخص التنفيذي المولّد',
      previewEn: snap.executiveSummary?.headline
        ? `Restore prior summary: ${snap.executiveSummary.headline.slice(0, 48)}`
        : 'Remove generated executive summary',
      alreadyReverted: revertedSet.has('executiveSummary'),
    });
  }

  if ('stage' in snap || 'grade' in snap || 'semester' in snap) {
    const label = [snap.stage, snap.grade, snap.semester].filter(Boolean).join(' · ');
    sections.push({
      key: 'metadata',
      labelAr: 'بيانات المرحلة والصف والفصل',
      labelEn: 'Stage, Grade & Term Metadata',
      previewAr: label ? `استعادة: ${label}` : 'استعادة التصنيف السابق',
      previewEn: label ? `Restore: ${label}` : 'Restore previous metadata',
      alreadyReverted: revertedSet.has('metadata'),
    });
  }

  return sections;
}

export function applyPartialActivityUndo(
  currentProject: LessonProject,
  entryId: string,
  selectedKeys: string[]
): {
  restoredProject: LessonProject;
  entries: LessonActivityEntry[];
  revertedEntry: LessonActivityEntry;
  revertedLabelsAr: string[];
  revertedLabelsEn: string[];
  fullyReverted: boolean;
} | null {
  if (!selectedKeys.length) return null;
  const entries = loadLessonActivityLog(currentProject.id);
  const target = entries.find((item) => item.id === entryId && !item.undone && !item.synthetic);
  if (!target) return null;

  const availableSections = getRestorableSectionsForEntry(target, currentProject);
  const availableMap = new Map(availableSections.map((s) => [s.key, s]));
  const validKeys = selectedKeys.filter((k) => availableMap.has(k));
  if (validKeys.length === 0) return null;

  const snap = target.beforeState;
  const restoredProject: LessonProject = safeClone(currentProject);
  const revertedLabelsAr: string[] = [];
  const revertedLabelsEn: string[] = [];

  for (const key of validKeys) {
    const meta = availableMap.get(key);
    if (meta) {
      revertedLabelsAr.push(meta.labelAr);
      revertedLabelsEn.push(meta.labelEn);
    }

    if (key === 'lessonPlan:all') {
      restoredProject.lessonPlan = safeClone(snap.lessonPlan);
      continue;
    }

    if (key.startsWith('lessonPlan:') && snap.lessonPlan) {
      if (!restoredProject.lessonPlan) {
        restoredProject.lessonPlan = safeClone(snap.lessonPlan);
        continue;
      }
      if (key === 'lessonPlan:rows') {
        if (snap.lessonPlan.officialPrepForm) {
          restoredProject.lessonPlan.officialPrepForm = {
            ...(restoredProject.lessonPlan.officialPrepForm || safeClone(snap.lessonPlan.officialPrepForm)),
            rows: safeClone(snap.lessonPlan.officialPrepForm.rows || []),
          };
        }
      } else if (key === 'lessonPlan:teacherNotes') {
        if (snap.lessonPlan.officialPrepForm) {
          restoredProject.lessonPlan.officialPrepForm = {
            ...(restoredProject.lessonPlan.officialPrepForm || safeClone(snap.lessonPlan.officialPrepForm)),
            teacherNotes: safeClone(snap.lessonPlan.officialPrepForm.teacherNotes || []),
          };
        }
      } else if (key === 'lessonPlan:homework') {
        restoredProject.lessonPlan.homework = safeClone(snap.lessonPlan.homework);
        if (snap.lessonPlan.officialPrepForm) {
          restoredProject.lessonPlan.officialPrepForm = {
            ...(restoredProject.lessonPlan.officialPrepForm || safeClone(snap.lessonPlan.officialPrepForm)),
            homeworkActivities: safeClone(snap.lessonPlan.officialPrepForm.homeworkActivities || []),
          };
        }
      } else if (key === 'lessonPlan:objectives') {
        restoredProject.lessonPlan.objectives = safeClone(snap.lessonPlan.objectives || []);
      } else if (key === 'lessonPlan:core') {
        restoredProject.lessonPlan.warmUp = safeClone(snap.lessonPlan.warmUp);
        restoredProject.lessonPlan.priorKnowledge = safeClone(snap.lessonPlan.priorKnowledge);
        restoredProject.lessonPlan.contentStages = safeClone(snap.lessonPlan.contentStages);
        restoredProject.lessonPlan.strategies = safeClone(snap.lessonPlan.strategies);
        restoredProject.lessonPlan.activities = safeClone(snap.lessonPlan.activities);
        restoredProject.lessonPlan.realLifeApplications = safeClone(snap.lessonPlan.realLifeApplications);
        restoredProject.lessonPlan.criticalQuestions = safeClone(snap.lessonPlan.criticalQuestions);
        restoredProject.lessonPlan.formativeAssessment = safeClone(snap.lessonPlan.formativeAssessment);
        restoredProject.lessonPlan.summativeAssessment = safeClone(snap.lessonPlan.summativeAssessment);
      }
      continue;
    }

    if (key === 'questionBank' && 'questionBank' in snap) {
      restoredProject.questionBank = safeClone(snap.questionBank);
    } else if (key === 'presentation' && 'presentation' in snap) {
      restoredProject.presentation = safeClone(snap.presentation);
    } else if (key === 'designConfig' && snap.designConfig) {
      restoredProject.designConfig = safeClone(snap.designConfig);
    } else if (key === 'interactiveLesson' && 'interactiveLesson' in snap) {
      restoredProject.interactiveLesson = safeClone(snap.interactiveLesson);
    } else if (key === 'electronicCompetition' && 'electronicCompetition' in snap) {
      restoredProject.electronicCompetition = safeClone(snap.electronicCompetition);
    } else if (key === 'educationalGame' && 'educationalGame' in snap) {
      restoredProject.educationalGame = safeClone(snap.educationalGame);
    } else if (key === 'educationalReel' && 'educationalReel' in snap) {
      restoredProject.educationalReel = safeClone(snap.educationalReel);
    } else if (key === 'scheduledSession' && 'scheduledSession' in snap) {
      restoredProject.scheduledSession = safeClone(snap.scheduledSession);
    } else if (key === 'executiveSummary' && 'executiveSummary' in snap && restoredProject.analysis) {
      restoredProject.analysis = {
        ...restoredProject.analysis,
        executiveSummary: safeClone(snap.executiveSummary),
      };
    } else if (key === 'metadata') {
      if ('stage' in snap) restoredProject.stage = snap.stage || '';
      if ('grade' in snap) restoredProject.grade = snap.grade || '';
      if ('semester' in snap) restoredProject.semester = snap.semester || '';
    }
  }

  const mergedRevertedKeys = Array.from(
    new Set([...(target.partiallyRevertedKeys || []), ...validKeys])
  );
  const allSectionKeys = availableSections.map((s) => s.key);
  const fullyReverted = allSectionKeys.every((k) => mergedRevertedKeys.includes(k));
  const nowIso = new Date().toISOString();

  const nextEntries = entries.map((item) =>
    item.id === entryId
      ? {
          ...item,
          partiallyRevertedKeys: mergedRevertedKeys,
          undone: fullyReverted,
          undoneAt: fullyReverted ? nowIso : item.undoneAt,
        }
      : item
  );
  saveLessonActivityLog(currentProject.id, nextEntries);

  return {
    restoredProject,
    entries: nextEntries,
    revertedEntry: target,
    revertedLabelsAr,
    revertedLabelsEn,
    fullyReverted,
  };
}

export function applyActivityUndo(
  currentProject: LessonProject,
  entryId: string
): {
  restoredProject: LessonProject;
  entries: LessonActivityEntry[];
  revertedEntry: LessonActivityEntry;
} | null {
  const entries = loadLessonActivityLog(currentProject.id);
  const target = entries.find((item) => item.id === entryId && !item.undone && !item.synthetic);
  if (!target) return null;

  const restoredProject: LessonProject = safeClone(currentProject);
  const snap = target.beforeState;
  if ('stage' in snap) restoredProject.stage = snap.stage || '';
  if ('grade' in snap) restoredProject.grade = snap.grade || '';
  if ('semester' in snap) restoredProject.semester = snap.semester || '';
  if ('scheduledSession' in snap) {
    restoredProject.scheduledSession = safeClone(snap.scheduledSession);
  }
  if ('executiveSummary' in snap && restoredProject.analysis) {
    restoredProject.analysis = {
      ...restoredProject.analysis,
      executiveSummary: safeClone(snap.executiveSummary),
    };
  }
  if ('lessonPlan' in snap) restoredProject.lessonPlan = safeClone(snap.lessonPlan);
  if ('questionBank' in snap) restoredProject.questionBank = safeClone(snap.questionBank);
  if ('presentation' in snap) restoredProject.presentation = safeClone(snap.presentation);
  if ('interactiveLesson' in snap) {
    restoredProject.interactiveLesson = safeClone(snap.interactiveLesson);
  }
  if ('electronicCompetition' in snap) {
    restoredProject.electronicCompetition = safeClone(snap.electronicCompetition);
  }
  if ('educationalGame' in snap) restoredProject.educationalGame = safeClone(snap.educationalGame);
  if ('educationalReel' in snap) restoredProject.educationalReel = safeClone(snap.educationalReel);
  if ('designConfig' in snap && snap.designConfig) {
    restoredProject.designConfig = safeClone(snap.designConfig);
  }

  const nowIso = new Date().toISOString();
  const nextEntries = entries.map((item) =>
    item.id === entryId ? { ...item, undone: true, undoneAt: nowIso } : item
  );
  saveLessonActivityLog(currentProject.id, nextEntries);

  return {
    restoredProject,
    entries: nextEntries,
    revertedEntry: target,
  };
}

export function loadCrossLessonChangelog(projects: LessonProject[]): CrossLessonChangelogItem[] {
  const projectMap = new Map<string, LessonProject>();
  projects.forEach((p) => projectMap.set(p.id, p));

  const aggregated: CrossLessonChangelogItem[] = [];

  for (const project of projects) {
    const entries = loadLessonActivityLog(project.id);
    for (const entry of entries) {
      aggregated.push({
        ...entry,
        resolvedActor: inferActivityActor(entry),
        resolvedProjectTitle: project.title || entry.projectTitle || 'درس بدون عنوان',
        resolvedProjectSubject: project.subject || entry.projectSubject || '',
        restorableSections: getRestorableSectionsForEntry(entry, project),
      });
    }

    // Include an AI initial generation milestone so newly uploaded lessons appear in the Settings changelog
    const createdIso = parseProjectTimestampIso(project.createdAt || project.updatedAt);
    const builtModulesAr: string[] = [];
    const builtModulesEn: string[] = [];
    if (project.lessonPlan) {
      builtModulesAr.push('خطة التحضير');
      builtModulesEn.push('Lesson Plan');
    }
    if (project.presentation?.slides?.length) {
      builtModulesAr.push(`عرض ${project.presentation.slides.length} شريحة`);
      builtModulesEn.push(`${project.presentation.slides.length}-slide Deck`);
    }
    if (project.interactiveLesson) {
      builtModulesAr.push('درس تفاعلي');
      builtModulesEn.push('Interactive Lesson');
    }
    if (project.questionBank?.length) {
      builtModulesAr.push(`${project.questionBank.length} سؤال`);
      builtModulesEn.push(`${project.questionBank.length} Questions`);
    }

    if (builtModulesAr.length > 0 && createdIso !== new Date(0).toISOString()) {
      aggregated.push({
        id: `milestone_ai_init_${project.id}`,
        projectId: project.id,
        projectTitle: project.title,
        projectSubject: project.subject,
        component: 'plan',
        actor: 'ai',
        impactLevel: 'major',
        actionLabelAr: 'توليد الحقيبة التعليمية الأولية بالذكاء الاصطناعي',
        actionLabelEn: 'Initial AI Lesson Package Generation',
        detailsAr: `المخرجات المُنشأة: ${builtModulesAr.join(' · ')}`,
        detailsEn: `Generated outputs: ${builtModulesEn.join(' · ')}`,
        createdAt: createdIso,
        synthetic: true,
        beforeState: {},
        resolvedActor: 'ai',
        resolvedProjectTitle: project.title || 'درس بدون عنوان',
        resolvedProjectSubject: project.subject || '',
        restorableSections: [],
      });
    }
  }

  return aggregated.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}
