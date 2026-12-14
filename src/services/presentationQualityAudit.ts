import type { DesignConfig, PresentationSlide } from '../types/lesson';

export type SlideAuditSeverity = 'warning' | 'suggestion';
export type SlideAuditCategory =
  | 'long_text'
  | 'missing_visual'
  | 'missing_notes'
  | 'missing_icon'
  | 'long_title'
  | 'missing_homework'
  | 'excessive_motion';

export interface SlideQualityIssue {
  id: string;
  slideIndex: number;
  slideNumber: number;
  slideTitle: string;
  severity: SlideAuditSeverity;
  category: SlideAuditCategory;
  messageAr: string;
  messageEn: string;
  hintAr: string;
  hintEn: string;
}

export interface PresentationQualitySummary {
  score: number; // 0 - 100
  totalSlides: number;
  warningCount: number;
  suggestionCount: number;
  slidesWithPhotoCount: number;
  slidesWithNotesCount: number;
  slidesWithExternalIconCount: number;
  missingVisualCount: number;
  issues: SlideQualityIssue[];
}

function countSlideWords(slide: PresentationSlide): number {
  const parts = [
    slide.subtitle || '',
    ...(slide.bullets || []),
    slide.callout || '',
    slide.formativeQuestion || '',
  ];
  const joined = parts.join(' ').trim();
  if (!joined) return 0;
  return joined.split(/\s+/).filter(Boolean).length;
}

function slideHasRealOrCustomVisual(slide: PresentationSlide): boolean {
  return Boolean(
    slide.imageDataUrl ||
      (slide.imageUrl && /^https:\/\//i.test(slide.imageUrl)) ||
      (slide.chartData && slide.chartData.values?.length >= 2) ||
      (slide.tableData && slide.tableData.rows?.length > 0) ||
      slide.layout === 'diagram_flow'
  );
}

/**
 * Deterministic pre-export presentation quality audit checking one-idea conciseness,
 * breathing whitespace, visual/diagram coverage, speaker notes, closing homework,
 * and restrained motion policy.
 */
export function auditPresentationBeforeExport(
  slides: PresentationSlide[],
  designConfig?: DesignConfig
): PresentationQualitySummary {
  const list = Array.isArray(slides) ? slides : [];
  const issues: SlideQualityIssue[] = [];

  let slidesWithPhotoCount = 0;
  let slidesWithNotesCount = 0;
  let slidesWithExternalIconCount = 0;
  let missingVisualCount = 0;

  if (designConfig?.motionLevel === 'dynamic') {
    issues.push({
      id: 'excessive_motion_global',
      slideIndex: 0,
      slideNumber: 1,
      slideTitle: list[0]?.title || 'العرض التقديمي',
      severity: 'suggestion',
      category: 'excessive_motion',
      messageAr: 'مستوى الحركة مضبوط على "ديناميكي" وقد يشتت انتباه الطلاب',
      messageEn: 'Motion level is set to "dynamic", which may distract students',
      hintAr: 'يُنصح بتفعيل الحركة الهادئة (Subtle) أو إيقافها لتوضيح التسلسل دون تشتيت.',
      hintEn: 'Use Subtle or None transitions to clarify sequence without distracting learners.',
    });
  }

  const hasClosingHomework = list.some(
    (s) =>
      (s.slideRole === 'closing_question' ||
        s.slideRole === 'closing_answer' ||
        s.layout === 'assessment' ||
        s.layout === 'summary') &&
      Boolean(s.homeworkTask?.trim())
  );

  list.forEach((slide, idx) => {
    const slideNum = idx + 1;
    const title = (slide.title || '').trim() || `Slide ${slideNum}`;
    const wordCount = countSlideWords(slide);
    const bulletCount = (slide.bullets || []).filter((b) => b.trim().length > 0).length;
    const hasVisual = slideHasRealOrCustomVisual(slide);
    const hasNotes = Boolean((slide.speakerNotes || '').trim().length >= 8);
    const hasIcon = Boolean(slide.customIconSvg || slide.iconId);

    if (hasVisual) slidesWithPhotoCount++;
    if (hasNotes) slidesWithNotesCount++;
    if (slide.customIconSvg) slidesWithExternalIconCount++;

    // 1. One Idea Per Slide + Concise Keywords + Whitespace check
    if (wordCount > 52 || bulletCount > 5) {
      issues.push({
        id: `long_text_${idx}`,
        slideIndex: idx,
        slideNumber: slideNum,
        slideTitle: title,
        severity: 'warning',
        category: 'long_text',
        messageAr: `تكديس معلومات (${wordCount} كلمة · ${bulletCount} نقاط) يقلل المساحة البيضاء`,
        messageEn: `Crowded slide (${wordCount} words · ${bulletCount} bullets)`,
        hintAr: 'التزم بفكرة واحدة لكل شريحة (3–5 نقاط مختصرة وكلمات مفتاحية) لترك مساحة بيضاء مريحة للعين.',
        hintEn: 'Keep one idea per slide (3–5 concise keyword bullets) for comfortable breathing space.',
      });
    }

    // 2. Long title check
    if (title.length > 72) {
      issues.push({
        id: `long_title_${idx}`,
        slideIndex: idx,
        slideNumber: slideNum,
        slideTitle: title,
        severity: 'suggestion',
        category: 'long_title',
        messageAr: `عنوان الشريحة طويل نسبيًا (${title.length} حرفًا)`,
        messageEn: `Slide title is quite long (${title.length} chars)`,
        hintAr: 'اختصار العنوان يمنع التفافه على أكثر من سطرين داخل PowerPoint.',
        hintEn: 'Shortening the title prevents awkward multi-line wrapping in PowerPoint.',
      });
    }

    // 3. Missing real photo/chart/table/diagram on visual slides
    if (!hasVisual) {
      missingVisualCount++;
      issues.push({
        id: `missing_visual_${idx}`,
        slideIndex: idx,
        slideNumber: slideNum,
        slideTitle: title,
        severity: idx === 0 || slide.layout === 'content_split' ? 'warning' : 'suggestion',
        category: 'missing_visual',
        messageAr: 'لا تحتوي الشريحة على صورة أو مخطط بياني أو شكل توضيحي بعد',
        messageEn: 'Slide has no external photo, chart, or diagram yet',
        hintAr: 'يمكنك جلب صورة مطابقة أو تفعيل مخطط/رسم بياني يدعم فكرة الشريحة.',
        hintEn: 'Attach a relevant visual, chart, or diagram shape to support this slide idea.',
      });
    }

    // 4. Missing speaker notes
    if (!hasNotes && idx > 0) {
      issues.push({
        id: `missing_notes_${idx}`,
        slideIndex: idx,
        slideNumber: slideNum,
        slideTitle: title,
        severity: 'warning',
        category: 'missing_notes',
        messageAr: 'ملاحظات المعلم (Speaker Notes) فارغة أو قصيرة جدًا',
        messageEn: 'Presenter speaker notes are missing or too brief',
        hintAr: 'إضافة توجيهات سريعة للشرح تساعد المعلم أثناء العرض المباشر.',
        hintEn: 'Adding concise talking points helps guide live classroom delivery.',
      });
    }

    // 5. Missing slide icon (for non-cover slides)
    if (!hasIcon && idx > 0) {
      issues.push({
        id: `missing_icon_${idx}`,
        slideIndex: idx,
        slideNumber: slideNum,
        slideTitle: title,
        severity: 'suggestion',
        category: 'missing_icon',
        messageAr: 'لا توجد أيقونة مميزة لعنوان الشريحة',
        messageEn: 'No icon emblem assigned to this slide header',
        hintAr: 'اختر أيقونة خارجية مطابقة للموضوع لتعزيز الهوية البصرية.',
        hintEn: 'Assign a topic-matched external icon to enhance visual hierarchy.',
      });
    }
  });

  if (list.length >= 4 && !hasClosingHomework) {
    const lastIdx = list.length - 1;
    issues.push({
      id: `missing_homework_${lastIdx}`,
      slideIndex: lastIdx,
      slideNumber: lastIdx + 1,
      slideTitle: list[lastIdx]?.title || 'الخاتمة',
      severity: 'suggestion',
      category: 'missing_homework',
      messageAr: 'شريحة الخاتمة لا تتضمن تكليفًا بسيطًا لتثبيت المعلومة',
      messageEn: 'Closing slide is missing a simple homework task to reinforce learning',
      hintAr: 'أضف تكليفًا تطبيقيًا بسيطًا في شريحة الختام لترسيخ الدرس لدى الطلاب.',
      hintEn: 'Add a short, actionable closing homework task to consolidate the lesson.',
    });
  }

  const warningCount = issues.filter((i) => i.severity === 'warning').length;
  const suggestionCount = issues.filter((i) => i.severity === 'suggestion').length;

  const penalty = warningCount * 9 + suggestionCount * 3;
  const score = list.length === 0 ? 0 : Math.max(25, Math.min(100, 100 - penalty));

  return {
    score,
    totalSlides: list.length,
    warningCount,
    suggestionCount,
    slidesWithPhotoCount,
    slidesWithNotesCount,
    slidesWithExternalIconCount,
    missingVisualCount,
    issues,
  };
}
