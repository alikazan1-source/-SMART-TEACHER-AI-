import type { AppLanguage, LessonProject } from '../types/lesson';
import { evaluateStudentEnthusiasm } from './studentEngagementAnalyzer';

export type LessonModuleId =
  | 'plan'
  | 'interactive'
  | 'presentation'
  | 'mindmap'
  | 'classroom-coach'
  | 'competition'
  | 'game'
  | 'reel'
  | 'questions'
  | 'audit'
  | 'history';

export interface LessonModuleReadiness {
  id: LessonModuleId;
  ready: boolean;
  readyLabel: string;
  metric: string;
  title: string;
  subtitle: string;
  previewLabel: string;
  previewSnippets: string[];
}

export interface ProjectReadinessSummary {
  modules: LessonModuleReadiness[];
  readyCount: number;
  totalCount: number;
  percent: number;
}

function trimSnippet(text: string | undefined, maxLen = 58): string {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  return clean.length > maxLen ? `${clean.slice(0, maxLen - 1)}…` : clean;
}

export function computeProjectModuleReadiness(
  project: LessonProject,
  lang: AppLanguage
): ProjectReadinessSummary {
  const isRtl = lang === 'ar';
  const idxSum = project.isLightweightIndex ? project.indexSummary : undefined;

  // 1. Official Prep Plan
  const officialRows = project.lessonPlan?.officialPrepForm?.rows || [];
  const timelineBlocks = project.lessonPlan?.timeline || [];
  const planRowsCount = officialRows.length || timelineBlocks.length || idxSum?.planRowsCount || 0;
  const planReady = idxSum
    ? Boolean(idxSum.hasLessonPlan)
    : Boolean(project.lessonPlan && planRowsCount > 0);
  const planSnippets: string[] = [];
  if (officialRows.length > 0) {
    officialRows.slice(0, 2).forEach((row) => {
      const s = trimSnippet(row.objective || row.stepsAndActivities);
      if (s) planSnippets.push(s);
    });
  } else if (project.lessonPlan?.objectives?.length) {
    project.lessonPlan.objectives.slice(0, 2).forEach((obj) => {
      const s = trimSnippet(obj.text);
      if (s) planSnippets.push(s);
    });
  } else if (idxSum?.summaryFocus) {
    planSnippets.push(trimSnippet(idxSum.summaryFocus));
  }
  if (project.scheduledSession?.date) {
    planSnippets.push(
      isRtl
        ? `مجدول: ${project.scheduledSession.date}${project.scheduledSession.time ? ` · ${project.scheduledSession.time}` : ''}`
        : `Scheduled: ${project.scheduledSession.date}${project.scheduledSession.time ? ` · ${project.scheduledSession.time}` : ''}`
    );
  }

  // 2. Interactive Lesson
  const stages = project.interactiveLesson?.stages || [];
  const stagesCount = stages.length || idxSum?.stagesCount || 0;
  const embeddedCount = project.interactiveLesson?.embeddedResources?.length || 0;
  const interactiveReady = idxSum
    ? Boolean(idxSum.hasInteractive)
    : Boolean(project.interactiveLesson && stagesCount > 0);
  const interactiveSnippets: string[] = [];
  stages.slice(0, 2).forEach((st) => {
    const s = trimSnippet(st.title);
    if (s) interactiveSnippets.push(s);
  });
  if (embeddedCount > 0) {
    interactiveSnippets.push(
      isRtl ? `${embeddedCount} رابط تفاعلي مضمّن` : `${embeddedCount} embedded link(s)`
    );
  } else if (project.interactiveLesson?.flashcards?.length) {
    interactiveSnippets.push(
      isRtl
        ? `${project.interactiveLesson.flashcards.length} بطاقات تعليمية تفاعلية`
        : `${project.interactiveLesson.flashcards.length} interactive flashcards`
    );
  } else if (idxSum?.hasInteractive && stagesCount > 0) {
    interactiveSnippets.push(
      isRtl ? `${stagesCount} محطات تفاعلية جاهزة للفتح` : `${stagesCount} interactive stages ready`
    );
  }

  // 3. Presentation & PowerPoint
  const slides = project.presentation?.slides || [];
  const slidesCount = slides.length || idxSum?.slidesCount || 0;
  const presentationReady = slidesCount > 0;
  const presentationSnippets: string[] = [];
  slides.slice(0, 2).forEach((sl, idx) => {
    const s = trimSnippet(sl.title);
    if (s) presentationSnippets.push(`${idx + 1}. ${s}`);
  });
  if (project.designConfig?.fontFamily) {
    presentationSnippets.push(
      isRtl
        ? `القالب: ${project.designConfig.fontFamily} · جاهز لتصدير PPTX`
        : `Theme: ${project.designConfig.fontFamily} · PPTX ready`
    );
  }

  // 3b. Interactive Mind Map & Study Flashcards
  const conceptCount = project.analysis?.concepts?.length ?? idxSum?.conceptsCount ?? 0;
  const quoteCount = project.analysis?.quotes?.length ?? idxSum?.quotesCount ?? 0;
  const ideaCount = project.analysis?.mainIdeas?.length || 0;
  const interactiveFlashcardCount = project.interactiveLesson?.flashcards?.length || 0;
  const mindmapItemsTotal =
    conceptCount + quoteCount + ideaCount + interactiveFlashcardCount + slidesCount;
  const mindmapReady = mindmapItemsTotal > 0;
  const mindmapSnippets: string[] = [];
  if (project.analysis?.concepts?.length) {
    const firstConcept = project.analysis.concepts[0];
    const s = trimSnippet(
      typeof firstConcept === 'string'
        ? firstConcept
        : `${firstConcept.term}: ${firstConcept.definition}`
    );
    if (s) mindmapSnippets.push(s);
  }
  if (project.analysis?.quotes?.length) {
    const firstQuote = project.analysis.quotes[0];
    const s = trimSnippet(typeof firstQuote === 'string' ? firstQuote : firstQuote.text);
    if (s) mindmapSnippets.push(s);
  } else if (project.analysis?.mainIdeas?.length) {
    const firstIdea = project.analysis.mainIdeas[0];
    const s = trimSnippet(typeof firstIdea === 'string' ? firstIdea : firstIdea.title || firstIdea.details);
    if (s) mindmapSnippets.push(s);
  }
  if (mindmapSnippets.length < 2) {
    mindmapSnippets.push(
      isRtl
        ? 'خريطة ذهنية للطباعة A4 وسبورة ذكية + بطاقات مراجعة'
        : 'Printable A4 & Smartboard mind map + study flashcards'
    );
  }

  // 3c. Student Enthusiasm Estimator & Classroom Roleplay Coach
  const enthusiasmReport = evaluateStudentEnthusiasm(project, lang);
  const coachSnippets: string[] = [
    isRtl
      ? `تقدير حماس الطلاب: ${enthusiasmReport.overallScore}% (${enthusiasmReport.tierLabel})`
      : `Estimated Enthusiasm: ${enthusiasmReport.overallScore}% (${enthusiasmReport.tierLabel})`,
    isRtl
      ? 'محاكاة الطالب المشاغب والمتميز للتدرّب على إدارة الفصل'
      : 'Roleplay disruptive & gifted students to practice classroom management',
  ];

  // 4. Electronic Competition & Formative Quizzes
  const compQuestions = project.electronicCompetition?.questions || [];
  const compCount = compQuestions.length || idxSum?.competitionCount || 0;
  const formativeCount = project.electronicCompetition?.formativeQuizzes?.length || 0;
  const competitionReady = idxSum
    ? Boolean(idxSum.hasCompetition)
    : compCount > 0 || formativeCount > 0;
  const competitionSnippets: string[] = [];
  if (project.electronicCompetition?.title) {
    competitionSnippets.push(trimSnippet(project.electronicCompetition.title));
  }
  if (compQuestions[0]?.prompt) {
    competitionSnippets.push(trimSnippet(compQuestions[0].prompt));
  }
  if (formativeCount > 0) {
    competitionSnippets.push(
      isRtl
        ? `${formativeCount} اختبارات قصيرة تكوينية داخل الدرس`
        : `${formativeCount} in-lesson formative quiz(zes)`
    );
  }

  // 5. Interactive Game Hub
  const game = project.educationalGame;
  const gameReady = idxSum
    ? Boolean(idxSum.hasGame)
    : Boolean(
        game &&
          ((game.memoryPairs?.length || 0) > 0 ||
            (game.sortItems?.length || 0) > 0 ||
            (game.pathStations?.length || 0) > 0 ||
            (game.wordPuzzles?.length || 0) > 0 ||
            (game.millionaireQuestions?.length || 0) > 0)
      );
  const gameTypeLabels: Record<string, { ar: string; en: string }> = {
    memory_match: { ar: 'مطابقة المفردات', en: 'Vocabulary Match' },
    concept_sort: { ar: 'فرز المفاهيم', en: 'Concept Sort' },
    treasure_path: { ar: 'خريطة الكنز', en: 'Treasure Path' },
    word_builder: { ar: 'تركيب الكلمات', en: 'Word Builder' },
    mini_millionaire: { ar: 'من سيربح المليون', en: 'Mini Millionaire' },
  };
  const gameSnippets: string[] = [];
  if (gameReady && game) {
    const modeLabel = gameTypeLabels[game.gameType]?.[isRtl ? 'ar' : 'en'] || game.gameType;
    gameSnippets.push(trimSnippet(game.title || modeLabel));
    const sampleItem =
      game.millionaireQuestions?.[0]?.question ||
      game.memoryPairs?.[0]?.cardA ||
      game.pathStations?.[0]?.title ||
      game.wordPuzzles?.[0]?.clue ||
      game.sortItems?.[0]?.text;
    if (sampleItem) gameSnippets.push(trimSnippet(sampleItem));
  }

  // 6. Educational Reels
  const reelScenes = project.educationalReel?.scenes || [];
  const reelScenesCount = reelScenes.length || idxSum?.reelScenesCount || 0;
  const reelReady = idxSum ? Boolean(idxSum.hasReel) : reelScenesCount > 0;
  const reelSnippets: string[] = [];
  if (reelReady && project.educationalReel) {
    if (project.educationalReel.title) {
      reelSnippets.push(trimSnippet(project.educationalReel.title));
    }
    if (reelScenes[0]?.headline) {
      reelSnippets.push(trimSnippet(reelScenes[0].headline));
    }
  }

  // 7. Question Bank
  const qBank = project.questionBank || [];
  const questionsCount = qBank.length || idxSum?.questionsCount || 0;
  const questionsReady = questionsCount > 0;
  const questionSnippets: string[] = [];
  qBank.slice(0, 2).forEach((q) => {
    const s = trimSnippet(q.question);
    if (s) questionSnippets.push(s);
  });

  // 8. Quality Audit
  const auditScore = project.qualityAudit?.sourceAlignmentScore ?? idxSum?.auditScore;
  const auditReady = Boolean((project.qualityAudit || idxSum?.auditScore !== undefined) && (auditScore ?? 0) > 0);
  const auditSnippets: string[] = [];
  if (project.qualityAudit) {
    if (project.qualityAudit.accuracySummary) {
      auditSnippets.push(trimSnippet(project.qualityAudit.accuracySummary));
    }
    auditSnippets.push(
      project.qualityAudit.timingValid
        ? isRtl
          ? 'توزيع زمن الحصة متوازن ومطابق'
          : 'Lesson timing is balanced'
        : isRtl
        ? 'يُنصح بمراجعة توزيع زمن الأنشطة'
        : 'Review lesson timing balance'
    );
  }

  // 9. Share & Revisions
  const shareReady = Boolean(project.isShared && project.shareToken);
  const shareSnippets: string[] = [];
  if (shareReady && project.shareToken) {
    shareSnippets.push(
      isRtl
        ? 'رابط القراءة فقط نشط وجاهز للمشاركة'
        : 'Public read-only link is live'
    );
    shareSnippets.push(`?share=${project.shareToken.slice(0, 12)}…`);
  } else {
    shareSnippets.push(
      isRtl
        ? 'الدرس خاص حاليًا — يمكنك تفعيل رابط للطلبة والزملاء'
        : 'Currently private — enable a read-only link anytime'
    );
  }

  const modules: LessonModuleReadiness[] = [
    {
      id: 'plan',
      ready: planReady,
      readyLabel: planReady
        ? isRtl
          ? 'جاهز'
          : 'Ready'
        : isRtl
        ? 'يحتاج إعداد'
        : 'Needs setup',
      title: isRtl ? 'نموذج التحضير المعتمد' : 'Official Prep Plan',
      subtitle: isRtl
        ? 'الخطة الزمنية والأهداف والإجراءات والوسائل التعليمية'
        : 'Timeline, learning objectives, and official prep form',
      metric: `${project.durationMinutes} ${isRtl ? 'دقيقة' : 'min'}`,
      previewLabel: isRtl ? 'معاينة خطة الدرس' : 'Lesson Plan Preview',
      previewSnippets: planSnippets,
    },
    {
      id: 'interactive',
      ready: interactiveReady,
      readyLabel: interactiveReady
        ? isRtl
          ? 'جاهز'
          : 'Ready'
        : isRtl
        ? 'يحتاج إعداد'
        : 'Needs setup',
      title: isRtl ? 'الدرس التفاعلي' : 'Interactive Lesson',
      subtitle: isRtl
        ? 'عرض تفاعلي للطلبة مع محطات شرح وأنشطة وروابط مضمّنة'
        : 'Interactive classroom stages, activities, and embeds',
      metric: `${stagesCount} ${isRtl ? 'محطات' : 'stages'}`,
      previewLabel: isRtl ? 'المحطات الجاهزة' : 'Ready Stages',
      previewSnippets: interactiveSnippets,
    },
    {
      id: 'presentation',
      ready: presentationReady,
      readyLabel: presentationReady
        ? isRtl
          ? 'جاهز'
          : 'Ready'
        : isRtl
        ? 'يحتاج إعداد'
        : 'Needs setup',
      title: isRtl ? 'PowerPoint والتصميم' : 'PowerPoint & Studio',
      subtitle: isRtl
        ? 'الشرائح الرسمية بشعار الجمعية وتعديل القالب وتصدير PPTX'
        : 'Editable slides with official branding and PPTX export',
      metric: `${slidesCount} ${isRtl ? 'شريحة' : 'slides'}`,
      previewLabel: isRtl ? 'معاينة الشرائح' : 'Slide Preview',
      previewSnippets: presentationSnippets,
    },
    {
      id: 'mindmap',
      ready: mindmapReady,
      readyLabel: mindmapReady
        ? isRtl
          ? 'جاهز'
          : 'Ready'
        : isRtl
        ? 'يحتاج إعداد'
        : 'Needs setup',
      title: isRtl ? 'الخريطة الذهنية والبطاقات' : 'Mind Map & Flashcards',
      subtitle: isRtl
        ? 'خريطة ذهنية تفاعلية للسبورة والطباعة + بطاقات مراجعة للمصطلحات والشواهد'
        : 'Printable & Smartboard mind map + interactive review flashcards',
      metric:
        conceptCount + quoteCount > 0
          ? isRtl
            ? `${conceptCount} مصطلح · ${quoteCount} شاهد`
            : `${conceptCount} concepts · ${quoteCount} quotes`
          : isRtl
          ? 'جاهز للعرض والطباعة'
          : 'Ready to print',
      previewLabel: isRtl ? 'مفاهيم وشواهد الخريطة' : 'Mind Map & Cards Preview',
      previewSnippets: mindmapSnippets,
    },
    {
      id: 'classroom-coach',
      ready: true,
      readyLabel: isRtl ? 'جاهز' : 'Ready',
      title: isRtl ? 'حماس الطلاب ومحاكاة الفصل' : 'Enthusiasm & Roleplay',
      subtitle: isRtl
        ? 'تقدير تفاعل الطلاب مع نصائح التنشيط + تمثيل دور الطالب المشاغب والمتميز'
        : 'Student enthusiasm score, energy tips & classroom management roleplay',
      metric: isRtl
        ? `${enthusiasmReport.overallScore}% حماس متوقّع`
        : `${enthusiasmReport.overallScore}% enthusiasm`,
      previewLabel: isRtl ? 'مؤشر التفاعل والمحاكاة' : 'Engagement & Roleplay',
      previewSnippets: coachSnippets,
    },
    {
      id: 'competition',
      ready: competitionReady,
      readyLabel: competitionReady
        ? isRtl
          ? 'جاهز'
          : 'Ready'
        : isRtl
        ? 'يحتاج إنشاء'
        : 'Not created',
      title: isRtl ? 'المسابقة والاختبار التكويني' : 'Competition & Quizzes',
      subtitle: isRtl
        ? 'مسابقة صفية بمؤقت واختبارات تكوينية قصيرة وتقييم أقران'
        : 'Timed quiz arena, in-lesson formative quizzes & peer review',
      metric: competitionReady
        ? `${compCount} ${isRtl ? 'أسئلة' : 'questions'}`
        : isRtl
        ? 'جاهز للإنشاء'
        : 'Ready to build',
      previewLabel: isRtl ? 'معاينة المسابقة' : 'Competition Preview',
      previewSnippets: competitionSnippets,
    },
    {
      id: 'game',
      ready: gameReady,
      readyLabel: gameReady
        ? isRtl
          ? 'جاهز'
          : 'Ready'
        : isRtl
        ? 'يحتاج إنشاء'
        : 'Not created',
      title: isRtl ? 'مركز الألعاب التفاعلية' : 'Interactive Game Hub',
      subtitle: isRtl
        ? 'من سيربح المليون، مطابقة، فرز، خريطة كنز وتركيب كلمات'
        : 'Mini Millionaire, Memory, Sort, Treasure Path & Word Builder',
      metric: gameReady
        ? isRtl
          ? 'لعبة جاهزة'
          : 'Game ready'
        : isRtl
        ? '5 أنماط عمرية'
        : '5 age-adapted games',
      previewLabel: isRtl ? 'اللعبة المجهّزة' : 'Ready Game',
      previewSnippets: gameSnippets,
    },
    {
      id: 'reel',
      ready: reelReady,
      readyLabel: reelReady
        ? isRtl
          ? 'جاهز'
          : 'Ready'
        : isRtl
        ? 'يحتاج إنشاء'
        : 'Not created',
      title: isRtl ? 'فيديو ريلز تربوي' : 'Educational Reels',
      subtitle: isRtl
        ? 'تحويل الدرس إلى فيديو عمودي (9:16) بلمحة تربوية وصوت عربي'
        : 'Convert lesson into a 9:16 vertical reel with Arabic voiceover',
      metric: reelReady
        ? `${reelScenesCount} ${isRtl ? 'مشاهد' : 'scenes'}`
        : isRtl
        ? '9:16 + صوت AI'
        : '9:16 + AI voice',
      previewLabel: isRtl ? 'مشاهد الريلز' : 'Reel Preview',
      previewSnippets: reelSnippets,
    },
    {
      id: 'questions',
      ready: questionsReady,
      readyLabel: questionsReady
        ? isRtl
          ? 'جاهز'
          : 'Ready'
        : isRtl
        ? 'يحتاج إعداد'
        : 'Needs setup',
      title: isRtl ? 'بنك الأسئلة' : 'Question Bank',
      subtitle: isRtl
        ? 'أسئلة مصنّفة حسب بلوم ومنشئ الاختبارات وتصدير Excel'
        : 'Bloom-tagged questions, exam builder, and Excel export',
      metric: `${questionsCount} ${isRtl ? 'سؤال' : 'questions'}`,
      previewLabel: isRtl ? 'نماذج من الأسئلة' : 'Sample Questions',
      previewSnippets: questionSnippets,
    },
    {
      id: 'audit',
      ready: auditReady,
      readyLabel: auditReady
        ? isRtl
          ? 'مفحوص'
          : 'Verified'
        : isRtl
        ? 'قيد المراجعة'
        : 'Pending review',
      title: isRtl ? 'التحقق وجودة المصدر' : 'Quality Audit',
      subtitle: isRtl
        ? 'فحص تطابق المحتوى مع صفحات الكتاب المدرسي المرفوع'
        : 'Verify curriculum alignment against uploaded pages',
      metric: `${auditScore ?? 100}% ${isRtl ? 'تطابق' : 'match'}`,
      previewLabel: isRtl ? 'ملخص التدقيق' : 'Audit Summary',
      previewSnippets: auditSnippets,
    },
    {
      id: 'history',
      ready: shareReady,
      readyLabel: shareReady
        ? isRtl
          ? 'مُشارَك'
          : 'Shared'
        : isRtl
        ? 'خاص'
        : 'Private',
      title: isRtl ? 'النسخ والمشاركة' : 'Revisions & Share',
      subtitle: isRtl
        ? 'رمز QR للطلاب، رابط المشاركة، نتائج الطلبة وسجل النسخ'
        : 'Student QR code, share link, student results, and revisions',
      metric: shareReady
        ? isRtl
          ? 'رابط وQR مفعّل'
          : 'Link & QR active'
        : `${project.revisionCount || 1} ${isRtl ? 'نسخ' : 'revisions'}`,
      previewLabel: isRtl ? 'حالة المشاركة' : 'Share Status',
      previewSnippets: shareSnippets,
    },
  ];

  const readyCount = modules.filter((m) => m.ready).length;
  const totalCount = modules.length;
  const percent = Math.round((readyCount / totalCount) * 100);

  return { modules, readyCount, totalCount, percent };
}
