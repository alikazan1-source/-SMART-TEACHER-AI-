import type { AppLanguage, LessonProject } from '../types/lesson';
import type { LessonModuleId } from './moduleReadiness';
import {
  buildLessonFlashcards,
  loadFlashcardProgress,
  type StudyFlashcardItem,
} from '../utils/flashcardDeckBuilder';
import { buildPublicShareUrl } from './publicUrlService';

function getCombinedFlashcards(project: LessonProject, lang: AppLanguage): StudyFlashcardItem[] {
  const progress = loadFlashcardProgress(project.id);
  const base = buildLessonFlashcards(project, lang);
  const hidden = new Set(progress.hiddenCardIds || []);
  const merged: StudyFlashcardItem[] = [];
  const seen = new Set<string>();
  for (const card of [...base, ...(progress.customCards || [])]) {
    if (hidden.has(card.id) || seen.has(card.id)) continue;
    seen.add(card.id);
    merged.push(card);
  }
  return merged;
}

export type QuickActionModuleId = LessonModuleId | 'flashcards';

export type ModuleExportFormat =
  | 'docx'
  | 'pdf'
  | 'summary_pdf'
  | 'worksheet_docx'
  | 'pptx'
  | 'html'
  | 'xlsx'
  | 'csv'
  | 'competition_html'
  | 'competition_pdf'
  | 'txt'
  | 'json';

export interface ModuleExportActionDef {
  format: ModuleExportFormat;
  badge: string;
  labelAr: string;
  labelEn: string;
  requiresOnline?: boolean;
}

function sanitizeFileBase(raw: string, fallback = 'lesson'): string {
  const cleaned = (raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9\u0600-\u06FF_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 52);
  return cleaned || fallback;
}

/**
 * Returns the tailored export actions supported for a specific lesson module.
 */
export function getModuleExportActions(
  moduleId: QuickActionModuleId,
  project: LessonProject
): ModuleExportActionDef[] {
  const idx = project.indexSummary;
  const hasPlan = Boolean(project.lessonPlan || (project.isLightweightIndex && idx?.hasLessonPlan));
  const hasSlides =
    (project.presentation?.slides?.length || 0) > 0 ||
    Boolean(project.isLightweightIndex && (idx?.slidesCount || 0) > 0);
  const hasInteractive = Boolean(
    project.interactiveLesson ||
      project.lessonPlan ||
      (project.isLightweightIndex && (idx?.hasInteractive || idx?.hasLessonPlan))
  );
  const hasQuestions =
    (project.questionBank?.length || 0) > 0 ||
    Boolean(project.isLightweightIndex && (idx?.questionsCount || 0) > 0);
  const hasCompetition = Boolean(
    (project.electronicCompetition && (project.electronicCompetition.questions?.length || 0) > 0) ||
      (project.isLightweightIndex && (idx?.hasCompetition || (idx?.competitionCount || 0) > 0))
  );

  switch (moduleId) {
    case 'plan':
      return hasPlan
        ? [
            {
              format: 'docx',
              badge: 'Word',
              labelAr: 'تصدير خطة التحضير (Word)',
              labelEn: 'Export Lesson Plan (Word)',
              requiresOnline: true,
            },
            {
              format: 'pdf',
              badge: 'PDF',
              labelAr: 'تصدير خطة التحضير (PDF)',
              labelEn: 'Export Lesson Plan (PDF)',
            },
            {
              format: 'summary_pdf',
              badge: 'PDF',
              labelAr: 'تنزيل ملخص الدرس التنفيذي (PDF)',
              labelEn: 'Download Executive Summary (PDF)',
            },
            {
              format: 'worksheet_docx',
              badge: 'Word',
              labelAr: 'تنزيل بطاقة نشاط الطالب (Word)',
              labelEn: 'Download Student Worksheet (Word)',
              requiresOnline: true,
            },
          ]
        : [];

    case 'presentation':
      return hasSlides
        ? [
            {
              format: 'pptx',
              badge: 'PPTX',
              labelAr: 'تحميل العرض التقديمي (PowerPoint)',
              labelEn: 'Download Slides (PowerPoint)',
              requiresOnline: true,
            },
            {
              format: 'txt',
              badge: 'TXT',
              labelAr: 'تنزيل نص الشرائح والملاحظات',
              labelEn: 'Download Slides Outline (.txt)',
            },
          ]
        : [];

    case 'interactive':
      return hasInteractive
        ? [
            {
              format: 'html',
              badge: 'HTML',
              labelAr: 'تصدير الدرس التفاعلي (يعمل بلا إنترنت)',
              labelEn: 'Export Offline Interactive HTML',
            },
            {
              format: 'txt',
              badge: 'TXT',
              labelAr: 'تنزيل ملخص الدرس التفاعلي',
              labelEn: 'Download Interactive Summary (.txt)',
            },
          ]
        : [];

    case 'questions':
      return hasQuestions
        ? [
            {
              format: 'xlsx',
              badge: 'Excel',
              labelAr: 'تصدير بنك الأسئلة (Excel)',
              labelEn: 'Export Question Bank (Excel)',
            },
            {
              format: 'csv',
              badge: 'CSV',
              labelAr: 'تصدير بنك الأسئلة (CSV)',
              labelEn: 'Export Question Bank (CSV)',
            },
            {
              format: 'txt',
              badge: 'TXT',
              labelAr: 'تنزيل الأسئلة مع الإجابات (TXT)',
              labelEn: 'Download Questions & Key (.txt)',
            },
          ]
        : [];

    case 'competition':
      return hasCompetition
        ? [
            {
              format: 'competition_html',
              badge: 'HTML',
              labelAr: 'تصدير المسابقة التفاعلية (HTML)',
              labelEn: 'Export Offline Competition (HTML)',
            },
            {
              format: 'competition_pdf',
              badge: 'PDF',
              labelAr: 'تصدير ورقة المسابقة الرسمية (PDF)',
              labelEn: 'Export Official Competition (PDF)',
            },
            {
              format: 'txt',
              badge: 'TXT',
              labelAr: 'تنزيل أسئلة المسابقة (TXT)',
              labelEn: 'Download Competition Script (.txt)',
            },
          ]
        : [];

    case 'flashcards':
      return [
        {
          format: 'txt',
          badge: 'TXT',
          labelAr: 'تنزيل بطاقات المراجعة (TXT)',
          labelEn: 'Download Study Flashcards (.txt)',
        },
        {
          format: 'json',
          badge: 'JSON',
          labelAr: 'تصدير بيانات البطاقات (JSON)',
          labelEn: 'Export Flashcards Data (.json)',
        },
      ];

    case 'mindmap':
    case 'classroom-coach':
    case 'game':
    case 'reel':
    case 'audit':
    case 'history':
    default:
      return [
        {
          format: 'txt',
          badge: 'TXT',
          labelAr: 'تنزيل محتوى المكوّن (TXT)',
          labelEn: 'Download Module Content (.txt)',
        },
        {
          format: 'json',
          badge: 'JSON',
          labelAr: 'تصدير نسخة منظّمة (JSON)',
          labelEn: 'Export Structured Copy (.json)',
        },
      ];
  }
}

/**
 * Returns the student direct share URL for modules accessible via SharedLessonView, if sharing is enabled.
 */
export function getModuleShareUrl(
  project: LessonProject,
  moduleId: QuickActionModuleId
): string | null {
  if (!project.isShared || !project.shareToken) return null;
  const tabMap: Partial<Record<QuickActionModuleId, string>> = {
    interactive: 'interactive',
    flashcards: 'flashcards',
    competition: 'competition',
    game: 'game',
    reel: 'reel',
    presentation: 'slides',
  };
  const targetTab = tabMap[moduleId];
  const query = targetTab
    ? `/?share=${encodeURIComponent(project.shareToken)}&tab=${encodeURIComponent(targetTab)}`
    : `/?share=${encodeURIComponent(project.shareToken)}`;
  return buildPublicShareUrl(query);
}

/**
 * Extracts cleanly formatted plain text representing a single lesson module's content
 * so teachers can paste it directly into WhatsApp, Google Docs, Word, or class groups.
 */
export function buildModuleCopyText(
  project: LessonProject,
  moduleId: QuickActionModuleId,
  lang: AppLanguage
): string {
  const isRtl = lang === 'ar';
  const headerLines = [
    `${isRtl ? 'الدرس' : 'Lesson'}: ${project.title}`,
    `${isRtl ? 'المادة' : 'Subject'}: ${project.subject}${project.grade ? ` · ${project.grade}` : ''} · ${project.durationMinutes} ${isRtl ? 'دقيقة' : 'min'}`,
    '----------------------------------------',
  ];

  if (moduleId === 'plan') {
    const plan = project.lessonPlan;
    if (!plan) {
      return [...headerLines, isRtl ? 'لا توجد خطة درس مولّدة بعد.' : 'No lesson plan generated yet.'].join('\n');
    }
    const lines = [...headerLines, isRtl ? '【خطة الدرس المعتمدة】' : '[Approved Lesson Plan]'];
    if (plan.objectives?.length) {
      lines.push('', isRtl ? 'الأهداف التعليمية:' : 'Learning Objectives:');
      plan.objectives.forEach((o, i) => lines.push(`${i + 1}. ${o.text}`));
    }
    if (plan.warmUp?.hook) {
      lines.push('', `${isRtl ? 'التمهيد والتهيئة الحافزة' : 'Warm-Up'}: ${plan.warmUp.hook}`);
    }
    if (plan.contentStages?.length) {
      lines.push('', isRtl ? 'محاور ومراحل عرض الدرس:' : 'Lesson Stages:');
      plan.contentStages.forEach((s, i) => {
        lines.push(`${i + 1}. ${s.title}${s.summary ? ` — ${s.summary}` : ''}`);
        (s.keyPoints || []).forEach((kp) => lines.push(`   • ${kp}`));
      });
    }
    if (plan.strategies?.length) {
      lines.push('', `${isRtl ? 'استراتيجيات التدريس' : 'Strategies'}: ${plan.strategies.join(' · ')}`);
    }
    if (plan.activities?.length) {
      lines.push('', isRtl ? 'الأنشطة الصفية:' : 'Classroom Activities:');
      plan.activities.forEach((a, i) =>
        lines.push(`${i + 1}. ${a.title} (${a.minutes} ${isRtl ? 'د' : 'm'}): ${a.instructions}`)
      );
    }
    if (plan.formativeAssessment?.length) {
      lines.push('', isRtl ? 'التقويم التكويني:' : 'Formative Assessment:');
      plan.formativeAssessment.forEach((q, i) => lines.push(`${i + 1}. ${q}`));
    }
    if (plan.homework?.task) {
      lines.push('', `${isRtl ? 'الواجب المنزلي' : 'Homework'}: ${plan.homework.task}`);
    }
    return lines.join('\n');
  }

  if (moduleId === 'presentation') {
    const slides = project.presentation?.slides || [];
    if (!slides.length) {
      return [...headerLines, isRtl ? 'لا توجد شرائح عرض مولّدة بعد.' : 'No presentation slides generated yet.'].join('\n');
    }
    const lines = [
      ...headerLines,
      isRtl ? `【العرض التقديمي — ${slides.length} شريحة】` : `[Presentation Deck — ${slides.length} Slides]`,
    ];
    slides.forEach((s, idx) => {
      lines.push('', `${isRtl ? 'شريحة' : 'Slide'} ${idx + 1}: ${s.title}`);
      if (s.subtitle) lines.push(`  ${s.subtitle}`);
      (s.bullets || []).forEach((b) => lines.push(`  • ${b}`));
      if (s.speakerNotes) {
        lines.push(`  [${isRtl ? 'ملاحظة المعلم' : 'Speaker Notes'}]: ${s.speakerNotes}`);
      }
    });
    return lines.join('\n');
  }

  if (moduleId === 'interactive') {
    const il = project.interactiveLesson;
    if (!il) {
      return [...headerLines, isRtl ? 'لا يوجد درس تفاعلي بعد.' : 'No interactive lesson generated yet.'].join('\n');
    }
    const lines = [...headerLines, isRtl ? '【الدرس التفاعلي للطلبة】' : '[Interactive Student Lesson]'];
    if (il.openingScreen?.headline) {
      lines.push('', `${il.openingScreen.headline}${il.openingScreen.subtitle ? ` — ${il.openingScreen.subtitle}` : ''}`);
    }
    if (il.openingScreen?.hookQuestion) {
      lines.push(`${isRtl ? 'سؤال التهيئة' : 'Hook Question'}: ${il.openingScreen.hookQuestion}`);
    }
    if (il.stages?.length) {
      lines.push('', isRtl ? 'مراحل التعلم التفاعلي:' : 'Interactive Stages:');
      il.stages.forEach((stage, idx) => {
        lines.push(`${idx + 1}. ${stage.title}`);
        if (stage.body) lines.push(`   ${stage.body}`);
        if (stage.keyTakeaway) lines.push(`   ★ ${stage.keyTakeaway}`);
      });
    }
    if (il.mcqQuestions?.length) {
      lines.push('', isRtl ? 'أسئلة الاختيار من متعدد:' : 'Multiple-Choice Checkpoints:');
      il.mcqQuestions.forEach((mq, i) => {
        lines.push(`${i + 1}. ${mq.question}`);
        (mq.options || []).forEach((opt, oi) =>
          lines.push(`   - ${opt}${oi === mq.correctIndex ? ' ✓' : ''}`)
        );
      });
    }
    if (il.trueFalseQuestions?.length) {
      lines.push('', isRtl ? 'أسئلة الصح والخطأ:' : 'True / False Checkpoints:');
      il.trueFalseQuestions.forEach((tf, i) => {
        lines.push(
          `${i + 1}. ${tf.statement} [${tf.isTrue ? (isRtl ? 'صح' : 'True') : isRtl ? 'خطأ' : 'False'}]`
        );
      });
    }
    if (il.fillBlankQuestions?.length) {
      lines.push('', isRtl ? 'أكمل الفراغ:' : 'Fill in the Blank:');
      il.fillBlankQuestions.forEach((fb, i) => {
        lines.push(`${i + 1}. ${fb.sentenceWithBlank} (${fb.correctAnswer})`);
      });
    }
    return lines.join('\n');
  }

  if (moduleId === 'questions') {
    const qs = project.questionBank || [];
    if (!qs.length) {
      return [...headerLines, isRtl ? 'لا توجد أسئلة في بنك الأسئلة بعد.' : 'No questions in the bank yet.'].join('\n');
    }
    const lines = [
      ...headerLines,
      isRtl ? `【بنك الأسئلة — ${qs.length} سؤال】` : `[Question Bank — ${qs.length} Questions]`,
    ];
    qs.forEach((q, idx) => {
      lines.push('', `${idx + 1}. ${q.question}`);
      if (q.options?.length) {
        q.options.forEach((opt) => lines.push(`   - ${opt}`));
      }
      if (q.answer) {
        lines.push(`   ${isRtl ? 'الإجابة النموذجية' : 'Model Answer'}: ${q.answer}`);
      }
    });
    return lines.join('\n');
  }

  if (moduleId === 'competition') {
    const comp = project.electronicCompetition;
    if (!comp || !comp.questions?.length) {
      return [...headerLines, isRtl ? 'لا توجد مسابقة إلكترونية مولّدة بعد.' : 'No electronic competition generated yet.'].join('\n');
    }
    const lines = [
      ...headerLines,
      `${isRtl ? '【المسابقة الإلكترونية】' : '[Electronic Competition]'}: ${comp.title}`,
      comp.subtitle || '',
    ].filter(Boolean);
    comp.questions.forEach((q, idx) => {
      lines.push('', `${idx + 1}. ${q.prompt} (${q.points} ${isRtl ? 'نقطة' : 'pts'})`);
      if (q.options?.length) {
        q.options.forEach((opt, oi) =>
          lines.push(`   - ${opt}${oi === q.correctIndex ? ' ✓' : ''}`)
        );
      }
      if (q.pedagogicalFeedback) {
        lines.push(`   ${isRtl ? 'التوضيح' : 'Feedback'}: ${q.pedagogicalFeedback}`);
      }
    });
    return lines.join('\n');
  }

  if (moduleId === 'flashcards') {
    const deck = getCombinedFlashcards(project, lang);
    const lines = [
      ...headerLines,
      isRtl
        ? `【بطاقات المراجعة التفاعلية — ${deck.length} بطاقة】`
        : `[Interactive Review Flashcards — ${deck.length} Cards]`,
    ];
    deck.forEach((card, idx) => {
      lines.push('', `${idx + 1}. ${card.term}`);
      lines.push(`   ${isRtl ? 'الشرح/الإجابة' : 'Definition'}: ${card.definition}`);
      if (card.hint) lines.push(`   ${isRtl ? 'تلميح' : 'Hint'}: ${card.hint}`);
    });
    return lines.join('\n');
  }

  if (moduleId === 'mindmap') {
    const concepts = project.analysis?.concepts || [];
    const stages = project.lessonPlan?.contentStages || [];
    const lines = [...headerLines, isRtl ? '【الخريطة الذهنية والمفاهيم المحورية】' : '[Mind Map & Core Concepts]'];
    if (concepts.length) {
      lines.push('', isRtl ? 'المفاهيم والمصطلحات:' : 'Core Concepts:');
      concepts.forEach((c, i) => lines.push(`${i + 1}. ${c.term}: ${c.definition}`));
    }
    if (stages.length) {
      lines.push('', isRtl ? 'الفروع الرئيسة للدرس:' : 'Main Lesson Branches:');
      stages.forEach((s, i) => lines.push(`${i + 1}. ${s.title}`));
    }
    return lines.join('\n');
  }

  if (moduleId === 'classroom-coach') {
    const plan = project.lessonPlan;
    const lines = [...headerLines, isRtl ? '【دليل التفاعل والأنشطة الصفية】' : '[Classroom Engagement & Roleplay]'];
    if (plan?.warmUp?.hook) lines.push('', `${isRtl ? 'تهيئة حافزة' : 'Warm-Up Hook'}: ${plan.warmUp.hook}`);
    if (plan?.realLifeApplications?.length) {
      lines.push('', isRtl ? 'التطبيقات الحياتية والربط بالواقع:' : 'Real-Life Applications:');
      plan.realLifeApplications.forEach((r, i) => lines.push(`${i + 1}. ${r}`));
    }
    if (plan?.criticalQuestions?.length) {
      lines.push('', isRtl ? 'أسئلة التفكير الناقد والحوار:' : 'Critical Discussion Questions:');
      plan.criticalQuestions.forEach((q, i) =>
        lines.push(`${i + 1}. ${q.question}${q.expectedInsight ? ` — ${q.expectedInsight}` : ''}`)
      );
    }
    return lines.join('\n');
  }

  if (moduleId === 'game') {
    const g = project.educationalGame;
    if (!g) {
      return [...headerLines, isRtl ? 'لا توجد لعبة تعليمية مولّدة بعد.' : 'No educational game generated yet.'].join('\n');
    }
    const lines = [
      ...headerLines,
      `${isRtl ? '【اللعبة التعليمية】' : '[Educational Game]'}: ${g.title}`,
      g.subtitle || '',
      g.teacherNotes || '',
    ].filter(Boolean);
    if (g.memoryPairs?.length) {
      lines.push('', isRtl ? 'أزواج الذاكرة:' : 'Memory Match Pairs:');
      g.memoryPairs.forEach((p, i) => lines.push(`${i + 1}. ${p.cardA} ⇄ ${p.cardB}`));
    }
    if (g.sortItems?.length) {
      lines.push('', isRtl ? 'بطاقات التصنيف:' : 'Concept Sorting Items:');
      g.sortItems.forEach((item, i) => {
        const bucket = g.sortBuckets?.[item.bucketIndex]?.label || '';
        lines.push(`${i + 1}. ${item.text}${bucket ? ` → [${bucket}]` : ''}`);
      });
    }
    if (g.pathStations?.length) {
      lines.push('', isRtl ? 'محطات المسار:' : 'Treasure Path Stations:');
      g.pathStations.forEach((st, i) => {
        lines.push(`${i + 1}. ${st.title}: ${st.challenge}`);
        (st.options || []).forEach((opt, oi) =>
          lines.push(`   - ${opt}${oi === st.correctIndex ? ' ✓' : ''}`)
        );
      });
    }
    if (g.wordPuzzles?.length) {
      lines.push('', isRtl ? 'ألغاز الكلمات:' : 'Word Builder Puzzles:');
      g.wordPuzzles.forEach((wp, i) => lines.push(`${i + 1}. ${wp.clue} → ${wp.answerWord}`));
    }
    if (g.millionaireQuestions?.length) {
      lines.push('', isRtl ? 'أسئلة سباق المعرفة:' : 'Millionaire Quiz Items:');
      g.millionaireQuestions.forEach((mq, i) => {
        lines.push(`${i + 1}. ${mq.question}`);
        (mq.options || []).forEach((opt, oi) =>
          lines.push(`   - ${opt}${oi === mq.correctIndex ? ' ✓' : ''}`)
        );
      });
    }
    return lines.join('\n');
  }

  if (moduleId === 'reel') {
    const reel = project.educationalReel;
    if (!reel || !reel.scenes?.length) {
      return [...headerLines, isRtl ? 'لا يوجد سيناريو ريلز تعليمي بعد.' : 'No educational reel script yet.'].join('\n');
    }
    const lines = [
      ...headerLines,
      `${isRtl ? '【سيناريو الريلز التعليمي】' : '[Educational Reel Script]'}: ${reel.title}`,
      reel.subtitle || '',
    ].filter(Boolean);
    reel.scenes.forEach((sc, i) => {
      lines.push(
        '',
        `${isRtl ? 'مشهد' : 'Scene'} ${i + 1} (${sc.durationSeconds}s) — ${sc.headline}: ${sc.caption}`
      );
      if (sc.narration) lines.push(`  ${isRtl ? 'التعليق الصوتي' : 'Voiceover'}: ${sc.narration}`);
    });
    if (reel.closingCallToAction) {
      lines.push('', `${isRtl ? 'الختام والدعوة للتفاعل' : 'Closing CTA'}: ${reel.closingCallToAction}`);
    }
    if (reel.socialCaption) {
      lines.push('', `${isRtl ? 'وصف النشر' : 'Social Caption'}: ${reel.socialCaption}`);
    }
    return lines.join('\n');
  }

  if (moduleId === 'audit') {
    const audit = project.qualityAudit;
    if (!audit) {
      return [...headerLines, isRtl ? 'لم يُجرَ تدقيق الجودة التربوية بعد.' : 'No quality audit report yet.'].join('\n');
    }
    const lines = [
      ...headerLines,
      `${isRtl ? '【تقرير الجودة التربوية】' : '[Pedagogical Quality Audit]'}: ${audit.sourceAlignmentScore}%`,
      audit.accuracySummary || '',
      `${isRtl ? 'الزمن المخطط' : 'Planned Duration'}: ${audit.totalPlannedMinutes} ${isRtl ? 'دقيقة' : 'min'}`,
    ].filter(Boolean);
    if (audit.religiousSafetyWarning) {
      lines.push('', `${isRtl ? 'ملاحظة المراجعة الشرعية' : 'Religious Review Note'}: ${audit.religiousSafetyWarning}`);
    }
    if (audit.issues?.length) {
      lines.push('', isRtl ? 'ملاحظات وتوصيات التدقيق:' : 'Audit Notes & Recommendations:');
      audit.issues.forEach((issue) =>
        lines.push(`• [${issue.area}] ${issue.message}`)
      );
    }
    return lines.join('\n');
  }

  // history / fallback
  const shareUrl = project.isShared && project.shareToken
    ? buildPublicShareUrl(`/?share=${encodeURIComponent(project.shareToken)}`)
    : '';
  return [
    ...headerLines,
    `${isRtl ? 'عدد المراجعات' : 'Revisions'}: ${project.revisionCount || 1}`,
    shareUrl
      ? `${isRtl ? 'رابط مشاركة الطلبة' : 'Student Share Link'}: ${shareUrl}`
      : isRtl
      ? 'المشاركة العامة غير مفعّلة حاليًا.'
      : 'Student public sharing is currently disabled.',
  ].join('\n');
}

/**
 * Copies text reliably to clipboard with an iframe-safe textarea fallback.
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    ta.style.pointerEvents = 'none';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function extractModuleJsonPayload(project: LessonProject, moduleId: QuickActionModuleId, lang: AppLanguage): unknown {
  switch (moduleId) {
    case 'plan':
      return { title: project.title, subject: project.subject, lessonPlan: project.lessonPlan };
    case 'presentation':
      return { title: project.title, presentation: project.presentation };
    case 'interactive':
      return { title: project.title, interactiveLesson: project.interactiveLesson };
    case 'questions':
      return { title: project.title, questionBank: project.questionBank || [] };
    case 'competition':
      return { title: project.title, electronicCompetition: project.electronicCompetition };
    case 'game':
      return { title: project.title, educationalGame: project.educationalGame };
    case 'reel':
      return { title: project.title, educationalReel: project.educationalReel };
    case 'audit':
      return { title: project.title, qualityAudit: project.qualityAudit };
    case 'flashcards': {
      return {
        title: project.title,
        cards: getCombinedFlashcards(project, lang),
      };
    }
    default:
      return {
        title: project.title,
        subject: project.subject,
        concepts: project.analysis?.concepts || [],
        stages: project.lessonPlan?.contentStages || [],
      };
  }
}

/**
 * Executes a lazy-loaded, module-specific export action without inflating initial bundles.
 */
export async function exportModuleSpecificDeliverable(params: {
  project: LessonProject;
  moduleId: QuickActionModuleId;
  format: ModuleExportFormat;
  lang: AppLanguage;
  teacherName?: string;
  schoolName?: string;
}): Promise<void> {
  const { project, moduleId, format, lang, teacherName = '', schoolName = '' } = params;
  const safeBase = sanitizeFileBase(project.title, 'lesson');

  if (format === 'txt') {
    const text = buildModuleCopyText(project, moduleId, lang);
    const blob = new Blob(['\uFEFF' + text], { type: 'text/plain;charset=utf-8' });
    triggerBlobDownload(blob, `${safeBase}_${moduleId}.txt`);
    return;
  }

  if (format === 'json') {
    const payload = extractModuleJsonPayload(project, moduleId, lang);
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    triggerBlobDownload(blob, `${safeBase}_${moduleId}.json`);
    return;
  }

  if (format === 'docx') {
    const { apiDownloadDocx } = await import('./apiClient');
    await apiDownloadDocx(project, { teacherName, schoolName });
    return;
  }

  if (format === 'worksheet_docx') {
    const { apiDownloadStudentWorksheetDocx } = await import('./apiClient');
    await apiDownloadStudentWorksheetDocx(project, {
      includeWarmup: true,
      includeActivity: true,
      includeAssessment: true,
      includeHomework: true,
      teacherName,
      schoolName,
    });
    return;
  }

  if (format === 'pdf') {
    const { DEFAULT_LESSON_PLAN_PDF_OPTIONS, downloadLessonPlanPdf } = await import(
      './lessonPlanPdfExporter'
    );
    await downloadLessonPlanPdf(project, lang, {
      ...DEFAULT_LESSON_PLAN_PDF_OPTIONS,
      teacherName,
      schoolName,
    });
    return;
  }

  if (format === 'summary_pdf') {
    const { DEFAULT_LESSON_SUMMARY_PDF_OPTIONS, downloadLessonSummaryPdf } = await import(
      './lessonPlanPdfExporter'
    );
    await downloadLessonSummaryPdf(project, lang, {
      ...DEFAULT_LESSON_SUMMARY_PDF_OPTIONS,
      teacherName,
      schoolName,
    });
    return;
  }

  if (format === 'pptx') {
    const { apiDownloadPptx } = await import('./apiClient');
    await apiDownloadPptx(project);
    return;
  }

  if (format === 'html') {
    const { downloadStandaloneHtml } = await import('./htmlExporter');
    downloadStandaloneHtml(project);
    return;
  }

  if (format === 'xlsx') {
    const { exportQuestionsToExcel, flattenProjectQuestions } = await import(
      './questionBankExporter'
    );
    await exportQuestionsToExcel(flattenProjectQuestions([project]), lang, safeBase);
    return;
  }

  if (format === 'csv') {
    const { exportQuestionsToCsv, flattenProjectQuestions } = await import(
      './questionBankExporter'
    );
    exportQuestionsToCsv(flattenProjectQuestions([project]), lang, safeBase);
    return;
  }

  if (format === 'competition_html' && project.electronicCompetition) {
    const { downloadStandaloneCompetitionHtml } = await import('./competitionHtmlExporter');
    downloadStandaloneCompetitionHtml(project, project.electronicCompetition);
    return;
  }

  if (format === 'competition_pdf' && project.electronicCompetition) {
    const { buildDefaultOfficialPdfOptions, downloadOfficialCompetitionPdf } = await import(
      './competitionPdfExporter'
    );
    const opts = {
      ...buildDefaultOfficialPdfOptions(project, project.electronicCompetition, lang, schoolName),
      teacherName,
    };
    await downloadOfficialCompetitionPdf(project.electronicCompetition, lang, opts);
  }
}
