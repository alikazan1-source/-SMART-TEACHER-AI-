import type { LessonPlan, LessonProject, OfficialLessonPrepForm, OfficialPrepTableRow } from '../types/lesson';

/**
 * Returns the device's current local calendar date in ISO format (YYYY-MM-DD).
 */
export function getTodayLocalIsoDate(referenceDate: Date = new Date()): string {
  const year = referenceDate.getFullYear();
  const month = String(referenceDate.getMonth() + 1).padStart(2, '0');
  const day = String(referenceDate.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Stamps today's local date onto a newly generated LessonPlan's officialPrepForm
 * if the date is missing or blank, while still allowing the teacher to edit it later.
 */
export function stampTodayPrepDate(lessonPlan: LessonPlan, todayDate: string = getTodayLocalIsoDate()): LessonPlan {
  if (!lessonPlan?.officialPrepForm) return lessonPlan;
  const existingDate = (lessonPlan.officialPrepForm.date || '').trim();
  if (existingDate) return lessonPlan;
  return {
    ...lessonPlan,
    officialPrepForm: {
      ...lessonPlan.officialPrepForm,
      date: todayDate,
    },
  };
}

/**
 * Strips any legacy or repeated "نسخة مُكيّفة" / "Adapted" markers from lesson titles
 * so exported lesson plans and headers always show the clean lesson title.
 */
export function stripAdaptedTitleSuffix(rawTitle?: string | null): string {
  const input = String(rawTitle || '').trim();
  if (!input) return '';
  let cleaned = input;
  let prev = '';
  const pattern =
    /(?:\s*[—–\-|·:]*\s*(?:\(\s*نسخة\s*م[َُِ]?كي[ّ]?فة\s*\)|نسخة\s*م[َُِ]?كي[ّ]?فة|\(\s*adapted\s*\)|adapted)\s*)+$/i;

  while (cleaned !== prev) {
    prev = cleaned;
    cleaned = cleaned.replace(pattern, '').trim();
  }
  cleaned = cleaned
    .replace(/\s*[—–\-]\s*نسخة\s*م[َُِ]?كي[ّ]?فة/gi, '')
    .replace(/\(\s*نسخة\s*م[َُِ]?كي[ّ]?فة\s*\)/gi, '')
    .replace(/نسخة\s*م[َُِ]?كي[ّ]?فة/gi, '')
    .replace(/\s*[—–\-]\s*adapted\b/gi, '')
    .replace(/\(\s*adapted\s*\)/gi, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/[\s—–\-]+$/g, '')
    .trim();

  return cleaned || input;
}

/**
 * Returns the project's official structured lesson preparation form if generated,
 * or derives a clean editable structure from legacy LessonPlan fields so older
 * projects render seamlessly in the official 7-column table and DOCX export.
 */
export function resolveOfficialPrepForm(
  project: LessonProject,
  fallbackTeacherName?: string
): OfficialLessonPrepForm {
  const existing = project.lessonPlan?.officialPrepForm;
  if (existing && Array.isArray(existing.rows) && existing.rows.length > 0) {
    return {
      subject: existing.subject || project.subject || 'التربية الدينية',
      lessonTitle: stripAdaptedTitleSuffix(existing.lessonTitle || project.title || ''),
      grade: existing.grade || project.grade || '',
      date: existing.date !== undefined ? existing.date : getTodayLocalIsoDate(),
      teacherName: (existing.teacherName ?? fallbackTeacherName ?? '').trim(),
      durationMinutes: existing.durationMinutes || project.durationMinutes || 35,
      thinkingLevel: existing.thinkingLevel || 'الفهم والتطبيق والتحليل (تصنيف بلوم)',
      rows: existing.rows.map((r, idx) => ({
        id: r.id || `prep_row_${idx + 1}`,
        objective: r.objective || '',
        bloomLevel: r.bloomLevel || 'الفهم',
        method: r.method || '',
        stepsAndActivities: r.stepsAndActivities || '',
        examplesAndCitations: r.examplesAndCitations || '',
        aidsAndDocuments: r.aidsAndDocuments || '',
        minutes: Math.max(1, Math.round(Number(r.minutes) || 5)),
        assessment: r.assessment || '',
        origin: r.origin,
        pageRef: r.pageRef,
      })),
      homeworkActivities: Array.isArray(existing.homeworkActivities) ? existing.homeworkActivities : [],
      teacherNotes: Array.isArray(existing.teacherNotes) ? existing.teacherNotes : [],
    };
  }

  const plan = project.lessonPlan;
  const targetMinutes = project.durationMinutes || 35;
  const objs = plan?.objectives || [];
  const rowCount = Math.max(5, objs.length);
  const perRow = Math.max(3, Math.floor(targetMinutes / rowCount));
  const remainder = targetMinutes - perRow * rowCount;

  const bloomDefaults = ['التذكر', 'الفهم', 'التطبيق', 'التحليل', 'التقويم'];
  const allAssessments = [
    ...(plan?.formativeAssessment || []),
    ...(plan?.summativeAssessment || []),
  ];

  const rows: OfficialPrepTableRow[] = Array.from({ length: rowCount }, (_, idx) => {
    const obj = objs[idx];
    const stage = plan?.contentStages?.[idx];
    const act = plan?.activities?.[idx];
    const tl = plan?.timeline?.[idx];
    const quote = project.analysis?.quotes?.[idx];
    const example = project.analysis?.examples?.[idx];
    const realLife = plan?.realLifeApplications?.[idx];

    const citations = [
      quote ? `${quote.text} (${quote.pageRef})` : '',
      example ? `${example.text} (${example.pageRef})` : '',
      realLife || '',
    ]
      .filter(Boolean)
      .join('\n');

    return {
      id: `prep_row_${idx + 1}`,
      objective: obj?.text || stage?.title || `هدف سلوكي (${idx + 1})`,
      bloomLevel: bloomDefaults[idx % bloomDefaults.length],
      method: tl?.strategy || plan?.strategies?.[idx] || 'الحوار والمناقشة والتعلم التعاوني',
      stepsAndActivities: act
        ? `${act.title}: ${act.instructions}`
        : tl
        ? `المعلم: ${tl.teacherRole}\nالمتعلم: ${tl.studentRole}`
        : stage?.summary || '',
      examplesAndCitations: citations || 'الأمثلة والشواهد الواردة في الكتاب المدرسي.',
      aidsAndDocuments: 'الكتاب المدرسي، السبورة، بطاقات النشاط، العرض التقديمي.',
      minutes: perRow + (idx === rowCount - 1 ? remainder : 0),
      assessment: allAssessments[idx] || 'سؤال تقويمي بنائي يقيس تحقق الهدف.',
      origin: obj?.origin,
      pageRef: obj?.pageRef || stage?.pageRef,
    };
  });

  return {
    subject: project.subject || 'التربية الدينية',
    lessonTitle: stripAdaptedTitleSuffix(project.title || ''),
    grade: project.grade || '',
    date: getTodayLocalIsoDate(),
    teacherName: (fallbackTeacherName || '').trim(),
    durationMinutes: targetMinutes,
    thinkingLevel: 'متدرج وفق تصنيف بلوم (التذكر ← الفهم ← التطبيق ← التحليل ← التقويم)',
    rows,
    homeworkActivities: plan?.homework?.task ? [plan.homework.task] : [],
    teacherNotes: [
      'مراعاة التمايز التعليمي عبر أنشطة دعم مبسطة وأنشطة إثرائية للمتقدمين.',
      'التثبت من النصوص الشرعية والمفاهيم الواردة في الكتاب المدرسي أثناء العرض.',
    ],
  };
}
