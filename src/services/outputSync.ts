import type { LessonProject, PresentationSlide } from '../types/lesson';
import { enforcePresentationPedagogicalRules } from './presentationRules';
import { enrichDeckWithVisualsAndCharts } from './slideVisualGenerator';

/**
 * Synchronizes both output engines (PowerPoint PPTX slides & Standalone Interactive HTML)
 * from the teacher's approved lesson metadata and lesson plan so both outputs always
 * reflect the exact same approved pedagogical content.
 */
export function syncOutputsFromApprovedLesson(project: LessonProject): LessonProject {
  const isRtl = project.language !== 'en';
  const plan = project.lessonPlan;
  if (!plan) return project;

  const existingSlides = project.presentation?.slides || [];
  const nextSlides: PresentationSlide[] = [];

  // 1. Cover slide
  const existingCover = existingSlides.find((s) => s.layout === 'cover') || existingSlides[0];
  nextSlides.push({
    id: existingCover?.id || 'slide_cover',
    slideNumber: 1,
    layout: 'cover',
    slideRole: 'cover',
    title: project.title,
    subtitle:
      existingCover?.subtitle ||
      [project.subject, project.grade, project.semester].filter(Boolean).join(' · '),
    bullets: [],
    pageRef: existingCover?.pageRef || project.analysis?.pageReferences?.[0]?.pageLabel,
    visualDirection: existingCover?.visualDirection,
    illustrationSvg: existingCover?.illustrationSvg,
    imageDataUrl: existingCover?.imageDataUrl,
    illustrationCaption: existingCover?.illustrationCaption,
    speakerNotes:
      existingCover?.speakerNotes ||
      (isRtl
        ? `ترحيب بالطلاب وعرض عنوان الدرس (${project.title}) ومدة الحصة (${project.durationMinutes} دقيقة).`
        : `Welcome students and introduce "${project.title}" (${project.durationMinutes} min).`),
    origin: 'source',
  });

  // 2. Engaging Warm-Up slide (MUST come right after Cover and BEFORE Objectives)
  const existingWarmup = existingSlides.find((s) => s.layout === 'warmup' || s.slideRole === 'warmup');
  const firstQuote = project.analysis?.quotes?.[0]?.text;
  if (plan.warmUp?.hook || existingWarmup) {
    nextSlides.push({
      id: existingWarmup?.id || 'slide_warmup',
      slideNumber: nextSlides.length + 1,
      layout: 'warmup',
      slideRole: 'warmup',
      title: existingWarmup?.title || (isRtl ? 'التهيئة الحافزة والمدخل المشوّق' : 'Engaging Opening Warm-Up'),
      subtitle: `${plan.warmUp?.minutes || 5} ${isRtl ? 'دقائق' : 'min'}`,
      sacredCitation: existingWarmup?.sacredCitation || firstQuote,
      bullets: [
        plan.warmUp?.hook || '',
        ...(plan.priorKnowledge?.questions || []).slice(0, 2),
      ].filter(Boolean),
      callout: plan.warmUp?.teacherPrompt || existingWarmup?.callout,
      visualDirection: existingWarmup?.visualDirection,
      speakerNotes: plan.warmUp?.teacherPrompt || existingWarmup?.speakerNotes || '',
      origin: plan.warmUp?.origin || 'ai_suggestion',
    });
  }

  // 3. Approved Objectives slide (AFTER Warm-Up, BEFORE Body)
  const approvedObjectiveTexts = plan.officialPrepForm?.rows?.length
    ? plan.officialPrepForm.rows.map((r) => r.objective).filter(Boolean).slice(0, 6)
    : (plan.objectives || []).slice(0, 6).map((o) => o.text);

  if (approvedObjectiveTexts.length > 0) {
    const existingObj = existingSlides.find((s) => s.layout === 'objectives' || s.slideRole === 'objectives');
    nextSlides.push({
      id: existingObj?.id || 'slide_objectives',
      slideNumber: nextSlides.length + 1,
      layout: 'objectives',
      slideRole: 'objectives',
      title: isRtl ? 'الأهداف التعليمية (مخرجات التعلم)' : 'Approved Learning Objectives',
      subtitle: isRtl ? 'أن يكون الطالب قادرًا في نهاية الدرس على أن:' : 'By the end of the lesson, students can:',
      bullets: approvedObjectiveTexts,
      visualDirection: existingObj?.visualDirection,
      speakerNotes:
        existingObj?.speakerNotes ||
        (isRtl ? 'شارك الأهداف المتدرجة بوضوح مع الطلاب بعد التهيئة الحافزة.' : 'Review graduated objectives after warm-up.'),
      pageRef: plan.objectives?.find((o) => o.pageRef)?.pageRef,
      origin: 'source',
    });
  }

  // 4. Approved Content Stages slides (Body: paired Inquiry + Answer/Feedback per stage)
  (plan.contentStages || []).forEach((stage, idx) => {
    const existingStageSlide = existingSlides.find(
      (s) =>
        s.title === stage.title ||
        (stage.pageRef &&
          s.pageRef === stage.pageRef &&
          s.layout !== 'cover' &&
          s.layout !== 'warmup' &&
          s.layout !== 'objectives' &&
          s.layout !== 'answer_feedback')
    );
    const layout: PresentationSlide['layout'] =
      existingStageSlide?.layout && existingStageSlide.layout !== 'answer_feedback'
        ? existingStageSlide.layout
        : idx % 2 === 0
        ? 'activity'
        : 'content_split';

    nextSlides.push({
      id: existingStageSlide?.id || `slide_stage_${idx + 1}`,
      slideNumber: nextSlides.length + 1,
      layout,
      slideRole: 'inquiry_activity',
      title: stage.title,
      subtitle: stage.pageRef ? (isRtl ? `المرجع: ${stage.pageRef}` : `Ref: ${stage.pageRef}`) : undefined,
      sacredCitation: existingStageSlide?.sacredCitation,
      bullets: stage.keyPoints?.length ? stage.keyPoints.slice(0, 6) : [stage.summary],
      callout:
        existingStageSlide?.callout ||
        (isRtl
          ? 'نشاط استقصائي: استخرج الدليل من المصدر وناقش زميلك قبل عرض الإجابة.'
          : 'Inquiry task: gather source evidence and discuss before revealing the answer.'),
      tableData: existingStageSlide?.tableData,
      chartData: existingStageSlide?.chartData,
      illustrationSvg: existingStageSlide?.illustrationSvg,
      imageDataUrl: existingStageSlide?.imageDataUrl,
      illustrationCaption: existingStageSlide?.illustrationCaption,
      visualDirection: existingStageSlide?.visualDirection,
      visualSuggestion: existingStageSlide?.visualSuggestion,
      speakerNotes: existingStageSlide?.speakerNotes || stage.summary,
      pageRef: stage.pageRef,
      origin: stage.origin || 'source',
    });

    // Double-Slide Rule: pair each stage immediately with its Model Answer & Formative Feedback slide
    nextSlides.push({
      id: `slide_stage_${idx + 1}_answer`,
      slideNumber: nextSlides.length + 1,
      layout: 'answer_feedback',
      slideRole: 'answer_feedback',
      title: isRtl ? `الإجابة النموذجية والتغذية الراجعة — ${stage.title}` : `Model Answer & Feedback — ${stage.title}`,
      subtitle: stage.pageRef
        ? isRtl
          ? `التعليل المستند إلى المصدر (${stage.pageRef})`
          : `Source justification (${stage.pageRef})`
        : isRtl
        ? 'التعليل المستند إلى المصدر'
        : 'Source-based justification',
      bullets: [stage.summary, ...(stage.keyPoints || []).slice(0, 3)].filter(Boolean).slice(0, 6),
      formativeQuestion:
        plan.formativeAssessment?.[idx] ||
        project.questionBank?.[idx]?.question ||
        (isRtl ? `تحقق سريع: لخّص الفكرة المحورية في "${stage.title}" بأسلوبك.` : `Quick check: summarize "${stage.title}".`),
      speakerNotes: stage.summary,
      pageRef: stage.pageRef,
      origin: stage.origin || 'source',
    });
  });

  // 4b. Preserve any existing slide containing a custom editable table not already included
  existingSlides
    .filter((s) => s.tableData && s.tableData.headers?.length > 0 && !nextSlides.some((n) => n.id === s.id))
    .forEach((tableSlide) => {
      nextSlides.push({
        ...tableSlide,
        slideNumber: nextSlides.length + 1,
      });
    });

  // 5. Classroom Activities slide + Double-Slide Model Answer & Feedback slide
  if (plan.activities?.length) {
    const existingAct = existingSlides.find((s) => s.layout === 'activity');
    nextSlides.push({
      id: existingAct?.id || 'slide_activity',
      slideNumber: nextSlides.length + 1,
      layout: 'activity',
      slideRole: 'inquiry_activity',
      title: isRtl ? 'النشاط الصفي الاستقصائي والتطبيق العملي' : 'Classroom Inquiry Activity',
      subtitle: plan.activities.map((a) => a.title).slice(0, 2).join(' · '),
      bullets: plan.activities.slice(0, 4).map((a) => `${a.title} (${a.minutes} ${isRtl ? 'د' : 'm'}): ${a.instructions}`),
      callout: isRtl
        ? 'ناقشوا مع مجموعتكم واستنبطوا الدليل من الكتاب قبل عرض الإجابة النموذجية.'
        : 'Discuss in groups and gather source evidence before revealing the model answer.',
      speakerNotes: existingAct?.speakerNotes || plan.activities[0]?.instructions || '',
      visualDirection: existingAct?.visualDirection,
      origin: plan.activities[0]?.origin || 'ai_suggestion',
    });

    const existingFeedback = existingSlides.find((s) => s.layout === 'answer_feedback');
    nextSlides.push({
      id: existingFeedback?.id || 'slide_activity_feedback',
      slideNumber: nextSlides.length + 1,
      layout: 'answer_feedback',
      slideRole: 'answer_feedback',
      title: isRtl ? 'الإجابة النموذجية والتغذية الراجعة' : 'Model Answer & Feedback',
      subtitle: isRtl ? 'التعليل المستند إلى المصادر والتقويم البنائي' : 'Source-based justification & formative check',
      bullets: plan.activities
        .slice(0, 4)
        .map((a) => `${a.title}: ${a.expectedOutcome}`),
      formativeQuestion: plan.formativeAssessment?.[0] || project.questionBank?.[0]?.question,
      speakerNotes: existingFeedback?.speakerNotes || '',
      visualDirection: existingFeedback?.visualDirection,
      origin: 'source',
    });
  }

  // 6. Summary & Mind Map slide
  const existingSummary = existingSlides.find((s) => s.layout === 'summary');
  nextSlides.push({
    id: existingSummary?.id || 'slide_summary',
    slideNumber: nextSlides.length + 1,
    layout: 'diagram_flow',
    slideRole: 'summary',
    title: isRtl ? 'خلاصة الدرس والمفاهيم الرئيسة' : 'Lesson Summary & Key Concepts',
    subtitle: isRtl ? 'خريطة مفاهيمية شاملة لمحاور الدرس' : 'Concept map of lesson takeaways',
    bullets: (plan.contentStages || []).slice(0, 4).map((st) => `${st.title}: ${st.summary}`),
    callout: existingSummary?.callout,
    chartData: existingSummary?.chartData,
    illustrationSvg: existingSummary?.illustrationSvg,
    imageDataUrl: existingSummary?.imageDataUrl,
    illustrationCaption: existingSummary?.illustrationCaption,
    speakerNotes: existingSummary?.speakerNotes || '',
    visualDirection: existingSummary?.visualDirection,
    origin: 'source',
  });

  // 7. Closing Real-Life Reflection Question + Final Answer & Positive Reinforcement Slide
  const closingQ =
    plan.summativeAssessment?.[0] ||
    project.questionBank?.[0]?.question ||
    (isRtl ? 'كيف نطبّق قيم هذا الدرس في موقف عملي من حياتنا اليومية؟' : 'How can we apply today’s lesson in daily life?');
  nextSlides.push({
    id: 'slide_closing_question',
    slideNumber: nextSlides.length + 1,
    layout: 'assessment',
    slideRole: 'closing_question',
    title: isRtl ? 'الربط بالحياة والتقويم الختامي' : 'Real-Life Reflection & Closing Check',
    subtitle: isRtl ? 'تأمل وناقش قبل الانتقال للإجابة النموذجية' : 'Reflect and discuss before revealing the answer',
    bullets: [closingQ, ...(plan.realLifeApplications || []).slice(0, 2)].slice(0, 3),
    callout: isRtl ? 'استمع لإجابات الطلاب وشجّعهم على ربطها بأدلة الدرس.' : 'Invite student reflections tied to lesson evidence.',
    speakerNotes: closingQ,
    origin: 'ai_suggestion',
  });

  const primaryHomework =
    plan.officialPrepForm?.homeworkActivities?.find((h) => h.trim().length > 0) || plan.homework?.task;
  nextSlides.push({
    id: 'slide_closing_answer',
    slideNumber: nextSlides.length + 1,
    layout: 'answer_feedback',
    slideRole: 'closing_answer',
    title: isRtl ? 'الإجابة النموذجية والتعزيز الإيجابي' : 'Model Answer & Positive Reinforcement',
    subtitle: isRtl ? 'ختام الحصة والتطبيق الحياتي' : 'Closing reinforcement & takeaway',
    bullets: [
      ...(plan.realLifeApplications || []).slice(0, 3),
      ...(primaryHomework ? [`${isRtl ? 'النشاط البيتي: ' : 'Homework: '}${primaryHomework}`] : []),
    ].slice(0, 4),
    callout: isRtl
      ? 'أحسنتم يا أبطال! مشاركتكم وتفكيركم الاستقصائي اليوم كانا رائعين.'
      : 'Well done! Your active inquiry and thoughtful reflections made today’s lesson shine.',
    speakerNotes: primaryHomework || '',
    origin: 'ai_suggestion',
  });

  // Synchronize Interactive Lesson stages & opening screen with the same approved lesson plan
  const currentInteractive = project.interactiveLesson;
  const syncedInteractive = currentInteractive
    ? {
        ...currentInteractive,
        openingScreen: {
          ...currentInteractive.openingScreen,
          headline: project.title,
          subtitle:
            currentInteractive.openingScreen.subtitle ||
            [project.subject, project.grade].filter(Boolean).join(' · '),
          hookQuestion: plan.warmUp?.hook || currentInteractive.openingScreen.hookQuestion,
          estimatedMinutes: project.durationMinutes,
        },
        stages:
          plan.contentStages?.length > 0
            ? plan.contentStages.map((st, idx) => {
                const prevStage = currentInteractive.stages[idx];
                return {
                  id: prevStage?.id || st.id || `istage_${idx + 1}`,
                  title: st.title,
                  body: st.summary,
                  keyTakeaway: prevStage?.keyTakeaway || st.keyPoints?.[0] || st.summary,
                  visualDiagramType: prevStage?.visualDiagramType || (idx % 2 === 0 ? 'process_flow' : 'concept_map'),
                  visualItems: st.keyPoints?.length ? st.keyPoints : prevStage?.visualItems || [st.summary],
                  pageRef: st.pageRef || prevStage?.pageRef || '',
                  origin: st.origin || 'source',
                };
              })
            : currentInteractive.stages,
      }
    : undefined;

  const enforced = enforcePresentationPedagogicalRules(nextSlides, {
    title: project.title,
    subject: project.subject,
    grade: project.grade,
    language: project.language,
  });

  const visualSlides = enrichDeckWithVisualsAndCharts(
    enforced.slides,
    {
      title: project.title,
      subject: project.subject,
      language: project.language,
    },
    project.designConfig
  );

  return {
    ...project,
    requestedSlides: visualSlides.length,
    presentation: { slides: visualSlides },
    interactiveLesson: syncedInteractive,
  };
}
