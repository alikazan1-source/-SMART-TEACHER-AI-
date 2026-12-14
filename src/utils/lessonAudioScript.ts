import type {
  AppLanguage,
  LessonExecutiveSummary,
  LessonProject,
} from '../types/lesson';
import { resolveOfficialPrepForm } from './officialPrepHelper';

export type LessonAudioMode = 'prep_plan' | 'lesson_summary';

const BLOOM_ARABIC_LABELS: Record<string, string> = {
  remember: 'التذكر',
  remembering: 'التذكر',
  understand: 'الفهم',
  understanding: 'الفهم',
  apply: 'التطبيق',
  applying: 'التطبيق',
  analyze: 'التحليل',
  analyzing: 'التحليل',
  evaluate: 'التقويم',
  evaluating: 'التقويم',
  create: 'الإبداع',
  creating: 'الإبداع',
};

function localizeBloomForSpeech(raw: string | undefined, isRtl: boolean): string {
  const cleaned = cleanForSpeech(raw);
  if (!cleaned) return '';
  if (!isRtl) return cleaned;
  return BLOOM_ARABIC_LABELS[cleaned.toLowerCase()] || cleaned;
}

function hasArabicScript(text: string | undefined): boolean {
  return /[\u0600-\u06FF]{3,}/.test(text || '');
}

function cleanForSpeech(text: string | undefined): string {
  return (text || '')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/[*_`#~|<>[\]]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Estimates spoken duration in seconds (approx 115 Arabic words/min or 145 English words/min).
 */
export function estimateSpeechDurationSeconds(text: string, lang: AppLanguage): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  if (words === 0) return 0;
  const wpm = lang === 'ar' ? 115 : 145;
  return Math.max(8, Math.round((words / wpm) * 60));
}

export function formatAudioDuration(seconds: number, lang: AppLanguage): string {
  const safe = Math.max(0, Math.round(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  if (lang === 'ar') {
    if (mins === 0) return `${secs} ثانية`;
    if (secs === 0) return `${mins} دقيقة`;
    return `${mins} د ${secs} ث`;
  }
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

/**
 * Builds a clear, natural narration script suitable for Gemini 3.8 TTS or device speech,
 * covering either the teacher's full Official Lesson Preparation Plan or a crisp Lesson Summary.
 */
export function buildLessonAudioScript(
  project: LessonProject,
  mode: LessonAudioMode,
  lang: AppLanguage
): string {
  const contentSample = `${project.title || ''} ${project.subject || ''} ${project.analysis?.summary || ''}`;
  const isRtl = hasArabicScript(contentSample) || (project.language || lang) === 'ar';
  const prep = resolveOfficialPrepForm(project);
  const analysis = project.analysis;
  const plan = project.lessonPlan;
  const sections: string[] = [];

  if (mode === 'lesson_summary') {
    if (isRtl) {
      sections.push(
        `ملخص درس: ${cleanForSpeech(project.title)}. المادة: ${cleanForSpeech(project.subject)}${
          project.grade ? `، الصف: ${cleanForSpeech(project.grade)}` : ''
        }، وزمن الحصة ${project.durationMinutes} دقيقة.`
      );

      if (analysis?.executiveSummary?.headline) {
        sections.push(`الفكرة المحورية: ${cleanForSpeech(analysis.executiveSummary.headline)}.`);
      }

      const overview = analysis?.executiveSummary?.overview || analysis?.summary;
      if (overview) {
        sections.push(`نظرة عامة على الدرس: ${cleanForSpeech(overview)}`);
      }

      const ideas = (analysis?.mainIdeas || []).slice(0, 5);
      if (ideas.length > 0) {
        sections.push(
          `أبرز الأفكار الرئيسة: ${ideas
            .map((idea, idx) => `أولًا وثانيًا`.length ? `المحور ${idx + 1}: ${cleanForSpeech(idea.title)}. ${cleanForSpeech(idea.details)}` : '')
            .join(' ')}`
        );
      }

      const concepts = (analysis?.concepts || []).slice(0, 5);
      if (concepts.length > 0) {
        sections.push(
          `أهم المصطلحات والمفاهيم: ${concepts
            .map((c) => `${cleanForSpeech(c.term)}: ${cleanForSpeech(c.definition)}.`)
            .join(' ')}`
        );
      }

      const quotes = (analysis?.quotes || []).slice(0, 3);
      if (quotes.length > 0) {
        sections.push(
          `الشواهد والنصوص المعتمدة في الدرس: ${quotes
            .map((q) => cleanForSpeech(q.text))
            .join(' . والشاهد الآخر: ')}.`
        );
      }

      if (analysis?.executiveSummary?.teachingFocus) {
        sections.push(`توجيه سريع للتقديم الصفي: ${cleanForSpeech(analysis.executiveSummary.teachingFocus)}.`);
      }

      const reviewQuestions = (project.questionBank || []).slice(0, 2);
      if (reviewQuestions.length > 0) {
        sections.push(
          `سؤالان للمراجعة الختامية: ${reviewQuestions
            .map((q, idx) => `السؤال ${idx + 1}: ${cleanForSpeech(q.question)}`)
            .join(' . ')}`
        );
      }
    } else {
      sections.push(
        `Lesson Summary: ${cleanForSpeech(project.title)}. Subject: ${cleanForSpeech(project.subject)}${
          project.grade ? `, Grade: ${cleanForSpeech(project.grade)}` : ''
        }, Duration: ${project.durationMinutes} minutes.`
      );

      const overview = analysis?.executiveSummary?.overview || analysis?.summary;
      if (overview) {
        sections.push(`Executive Overview: ${cleanForSpeech(overview)}`);
      }

      const ideas = (analysis?.mainIdeas || []).slice(0, 5);
      if (ideas.length > 0) {
        sections.push(
          `Key Ideas: ${ideas
            .map((idea, idx) => `Point ${idx + 1}: ${cleanForSpeech(idea.title)}. ${cleanForSpeech(idea.details)}`)
            .join(' ')}`
        );
      }

      const concepts = (analysis?.concepts || []).slice(0, 5);
      if (concepts.length > 0) {
        sections.push(
          `Core Concepts: ${concepts
            .map((c) => `${cleanForSpeech(c.term)}: ${cleanForSpeech(c.definition)}.`)
            .join(' ')}`
        );
      }

      if (analysis?.executiveSummary?.teachingFocus) {
        sections.push(`Teaching Focus: ${cleanForSpeech(analysis.executiveSummary.teachingFocus)}.`);
      }
    }
  } else {
    // Full Official Preparation Plan Narration
    if (isRtl) {
      sections.push(
        `خطة التحضير الصوتي لدرس: ${cleanForSpeech(prep.lessonTitle || project.title)}. المادة: ${cleanForSpeech(
          prep.subject || project.subject
        )}${prep.grade ? `، الصف: ${cleanForSpeech(prep.grade)}` : ''}، والزمن الإجمالي للحصة ${
          prep.durationMinutes || project.durationMinutes
        } دقيقة.`
      );

      if (plan?.warmUp?.hook) {
        sections.push(
          `التهيئة والتمهيد ومدتها ${plan.warmUp.minutes || 5} دقائق: ${cleanForSpeech(plan.warmUp.hook)}. ${
            plan.warmUp.teacherPrompt ? `توجيه المعلم: ${cleanForSpeech(plan.warmUp.teacherPrompt)}.` : ''
          }`
        );
      }

      if (prep.rows.length > 0) {
        sections.push(`تفاصيل خطوات سير الدرس وفق نموذج التحضير المعتمد:`);
        prep.rows.slice(0, 8).forEach((row, idx) => {
          const parts: string[] = [];
          parts.push(`المرحلة رقم ${idx + 1}، ومدتها ${row.minutes || 5} دقائق.`);
          if (row.objective) {
            const bloomLabel = localizeBloomForSpeech(row.bloomLevel, true);
            parts.push(
              `الهدف السلوكي${bloomLabel ? ` في مستوى ${bloomLabel}` : ''}: ${cleanForSpeech(
                row.objective
              )}.`
            );
          }
          if (row.method) {
            parts.push(`أسلوب التدريس: ${cleanForSpeech(row.method)}.`);
          }
          if (row.stepsAndActivities) {
            parts.push(`الخطوات والأنشطة: ${cleanForSpeech(row.stepsAndActivities)}.`);
          }
          if (row.examplesAndCitations) {
            parts.push(`الشواهد والأمثلة: ${cleanForSpeech(row.examplesAndCitations)}.`);
          }
          if (row.assessment) {
            parts.push(`التقويم: ${cleanForSpeech(row.assessment)}.`);
          }
          sections.push(parts.join(' '));
        });
      } else if (plan?.objectives?.length) {
        sections.push(
          `الأهداف التعليمية: ${plan.objectives
            .slice(0, 5)
            .map((o, idx) => `الهدف ${idx + 1}: ${cleanForSpeech(o.text)}.`)
            .join(' ')}`
        );
      }

      if (prep.homeworkActivities?.length) {
        sections.push(
          `الواجب والأنشطة الختامية: ${prep.homeworkActivities
            .slice(0, 3)
            .map((h) => cleanForSpeech(h))
            .join(' . ')}.`
        );
      } else if (plan?.homework?.task) {
        sections.push(`الواجب المنزلي: ${cleanForSpeech(plan.homework.task)}.`);
      }

      if (prep.teacherNotes?.length) {
        sections.push(
          `ملاحظات سريعة للمعلم قبل دخول الصف: ${prep.teacherNotes
            .slice(0, 3)
            .map((n) => cleanForSpeech(n))
            .join(' . ')}.`
        );
      }
    } else {
      sections.push(
        `Lesson Preparation Audio Briefing for: ${cleanForSpeech(prep.lessonTitle || project.title)}. Subject: ${cleanForSpeech(
          prep.subject || project.subject
        )}${prep.grade ? `, Grade: ${cleanForSpeech(prep.grade)}` : ''}, Total duration: ${
          prep.durationMinutes || project.durationMinutes
        } minutes.`
      );

      if (plan?.warmUp?.hook) {
        sections.push(
          `Warm-up (${plan.warmUp.minutes || 5} minutes): ${cleanForSpeech(plan.warmUp.hook)}.`
        );
      }

      prep.rows.slice(0, 8).forEach((row, idx) => {
        const parts: string[] = [];
        parts.push(`Stage ${idx + 1}, ${row.minutes || 5} minutes.`);
        if (row.objective) parts.push(`Objective: ${cleanForSpeech(row.objective)}.`);
        if (row.method) parts.push(`Method: ${cleanForSpeech(row.method)}.`);
        if (row.stepsAndActivities) parts.push(`Activities: ${cleanForSpeech(row.stepsAndActivities)}.`);
        if (row.assessment) parts.push(`Assessment: ${cleanForSpeech(row.assessment)}.`);
        sections.push(parts.join(' '));
      });

      if (prep.homeworkActivities?.length) {
        sections.push(`Homework: ${prep.homeworkActivities.slice(0, 2).map(cleanForSpeech).join('. ')}.`);
      }
    }
  }

  return sections.filter(Boolean).join('\n\n').slice(0, 6200);
}

/**
 * Resolves a lesson's executive summary for instant display on the Home page card.
 * Uses the persisted AI executive summary when present, or derives a clean instant
 * preview from existing analysis/plan fields for older lessons.
 */
export function resolveLessonExecutiveSummary(
  project: LessonProject,
  lang: AppLanguage
): { summary: LessonExecutiveSummary; isAiGenerated: boolean } {
  const existing = project.analysis?.executiveSummary;
  if (existing && (existing.headline?.trim() || existing.overview?.trim())) {
    return {
      isAiGenerated: true,
      summary: {
        headline: existing.headline?.trim() || project.title,
        overview: existing.overview?.trim() || project.analysis?.summary?.trim() || '',
        keyHighlights: (existing.keyHighlights || []).filter(Boolean).slice(0, 4),
        teachingFocus: existing.teachingFocus?.trim() || '',
        generatedAt: existing.generatedAt,
      },
    };
  }

  if (
    project.isLightweightIndex &&
    project.indexSummary &&
    (project.indexSummary.summaryHeadline || project.indexSummary.summaryOverview)
  ) {
    return {
      isAiGenerated: Boolean(project.indexSummary.summaryIsAi),
      summary: {
        headline: project.indexSummary.summaryHeadline || project.title,
        overview: project.indexSummary.summaryOverview || '',
        keyHighlights: (project.indexSummary.summaryHighlights || []).filter(Boolean).slice(0, 3),
        teachingFocus: project.indexSummary.summaryFocus || '',
      },
    };
  }

  const isRtl = lang === 'ar';
  const analysis = project.analysis;
  const plan = project.lessonPlan;

  const firstIdea = analysis?.mainIdeas?.[0];
  const firstObjective =
    analysis?.extractedObjectives?.[0]?.text ||
    plan?.objectives?.[0]?.text ||
    plan?.officialPrepForm?.rows?.[0]?.objective ||
    '';

  const headline =
    cleanForSpeech(firstIdea?.title) ||
    cleanForSpeech(firstObjective).slice(0, 100) ||
    cleanForSpeech(project.title);

  const overview =
    cleanForSpeech(analysis?.summary) ||
    cleanForSpeech(
      (analysis?.mainIdeas || [])
        .slice(0, 2)
        .map((m) => m.details || m.title)
        .join(' — ')
    ) ||
    cleanForSpeech(
      (plan?.objectives || [])
        .slice(0, 2)
        .map((o) => o.text)
        .join(' · ')
    ) ||
    (isRtl
      ? `درس متكامل في مادة ${project.subject} لمدة ${project.durationMinutes} دقيقة مع خطة تحضير وعرض تقديمي وأنشطة تفاعلية.`
      : `Complete ${project.durationMinutes}-minute ${project.subject} lesson with prep plan, slides, and interactive activities.`);

  const highlights: string[] = [];
  (analysis?.concepts || []).slice(0, 2).forEach((c) => {
    const t = cleanForSpeech(c.term);
    if (t) highlights.push(t);
  });
  if (highlights.length < 3) {
    (analysis?.mainIdeas || []).slice(0, 3 - highlights.length).forEach((m) => {
      const t = cleanForSpeech(m.title);
      if (t && !highlights.includes(t)) highlights.push(t);
    });
  }
  if (highlights.length === 0 && (project.presentation?.slides?.length || 0) > 0) {
    highlights.push(
      isRtl
        ? `${project.presentation?.slides.length} شريحة عرض`
        : `${project.presentation?.slides.length} slides`
    );
  }

  return {
    isAiGenerated: false,
    summary: {
      headline,
      overview,
      keyHighlights: highlights.slice(0, 3),
      teachingFocus: cleanForSpeech(firstObjective).slice(0, 140),
    },
  };
}
