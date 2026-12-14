import type { AppLanguage, LessonProject, LessonScheduleMeta } from '../types/lesson';
import { resolveOfficialPrepForm } from '../utils/officialPrepHelper';

export interface LessonTaskAlert {
  id: string;
  severity: 'urgent' | 'warning' | 'info';
  category: 'incomplete_plan' | 'timing' | 'schedule' | 'verification';
  title: string;
  detail: string;
  actionTarget?: 'meta' | 'rows' | 'closing' | 'schedule' | 'audit';
  actionLabel?: string;
}

export interface ScheduleCountdownInfo {
  hasSchedule: boolean;
  status: 'none' | 'overdue' | 'imminent' | 'today' | 'tomorrow' | 'upcoming';
  minutesUntil: number | null;
  humanLabel: string;
  formattedDateTime: string;
}

export const ACADEMIC_CALENDAR_MILESTONES: Array<{
  id: string;
  labelAr: string;
  labelEn: string;
}> = [
  { id: 'month_1', labelAr: 'دروس الشهر الأول – التأسيس', labelEn: 'Month 1 – Foundation Unit' },
  { id: 'formative_week', labelAr: 'أسبوع التقويم التكويني', labelEn: 'Formative Assessment Week' },
  { id: 'midterm_review', labelAr: 'أسبوع المراجعة لمنتصف الفصل', labelEn: 'Midterm Review Week' },
  { id: 'midterm_exam', labelAr: 'اختبارات منتصف الفصل', labelEn: 'Midterm Exams Period' },
  { id: 'month_2', labelAr: 'دروس الشهر الثاني – التعمّق', labelEn: 'Month 2 – Deepening Unit' },
  { id: 'final_review', labelAr: 'المراجعة النهائية للفصل', labelEn: 'End-of-Term Final Review' },
];

export function evaluateScheduleProximity(
  schedule: LessonScheduleMeta | undefined,
  lang: AppLanguage,
  now: Date = new Date()
): ScheduleCountdownInfo {
  const isRtl = lang === 'ar';
  if (!schedule || !schedule.date) {
    return {
      hasSchedule: false,
      status: 'none',
      minutesUntil: null,
      humanLabel: isRtl ? 'لم يُحدَّد موعد الحصة في التقويم بعد' : 'No class session scheduled yet',
      formattedDateTime: '',
    };
  }

  const timeStr = schedule.time && /^\d{2}:\d{2}$/.test(schedule.time) ? schedule.time : '08:00';
  const target = new Date(`${schedule.date}T${timeStr}:00`);
  if (Number.isNaN(target.getTime())) {
    return {
      hasSchedule: false,
      status: 'none',
      minutesUntil: null,
      humanLabel: isRtl ? 'تاريخ الحصة غير صالح' : 'Invalid session date',
      formattedDateTime: '',
    };
  }

  const diffMs = target.getTime() - now.getTime();
  const diffMinutes = Math.round(diffMs / 60000);
  const formattedDateTime = target.toLocaleString(isRtl ? 'ar-SA' : 'en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  if (diffMinutes < -60) {
    return {
      hasSchedule: true,
      status: 'overdue',
      minutesUntil: diffMinutes,
      humanLabel: isRtl ? 'تجاوز موعد الحصة المجدول' : 'Scheduled session time passed',
      formattedDateTime,
    };
  }

  if (diffMinutes <= 0) {
    return {
      hasSchedule: true,
      status: 'imminent',
      minutesUntil: diffMinutes,
      humanLabel: isRtl ? 'موعد الحصة الآن!' : 'Class session is starting now!',
      formattedDateTime,
    };
  }

  if (diffMinutes <= 180) {
    const hrs = Math.floor(diffMinutes / 60);
    const mins = diffMinutes % 60;
    const span =
      hrs > 0
        ? isRtl
          ? `${hrs} س و${mins} د`
          : `${hrs}h ${mins}m`
        : isRtl
        ? `${mins} دقيقة`
        : `${mins} min`;
    return {
      hasSchedule: true,
      status: 'imminent',
      minutesUntil: diffMinutes,
      humanLabel: isRtl ? `تبدأ الحصة بعد ${span}` : `Starts in ${span}`,
      formattedDateTime,
    };
  }

  if (diffMinutes <= 24 * 60) {
    const hrs = Math.round(diffMinutes / 60);
    return {
      hasSchedule: true,
      status: 'today',
      minutesUntil: diffMinutes,
      humanLabel: isRtl ? `قريبة جدًا — خلال ${hrs} ساعة` : `Coming up in ${hrs} hours`,
      formattedDateTime,
    };
  }

  if (diffMinutes <= 48 * 60) {
    return {
      hasSchedule: true,
      status: 'tomorrow',
      minutesUntil: diffMinutes,
      humanLabel: isRtl ? 'موعد الحصة غدًا' : 'Scheduled for tomorrow',
      formattedDateTime,
    };
  }

  const days = Math.ceil(diffMinutes / (60 * 24));
  return {
    hasSchedule: true,
    status: 'upcoming',
    minutesUntil: diffMinutes,
    humanLabel: isRtl ? `متبقّي ${days} أيام على الحصة` : `${days} days until class`,
    formattedDateTime,
  };
}

export function computeLessonCompletenessTasks(
  project: LessonProject,
  lang: AppLanguage,
  now: Date = new Date()
): {
  alerts: LessonTaskAlert[];
  completionPercent: number;
  scheduleInfo: ScheduleCountdownInfo;
} {
  const isRtl = lang === 'ar';
  const scheduleInfo = evaluateScheduleProximity(project.scheduledSession, lang, now);

  // When rendering from the lightweight dashboard index, rely on the precomputed plan completion
  // percentage + live schedule proximity without triggering false "empty lesson plan" alerts.
  if (project.isLightweightIndex && project.indexSummary) {
    const cachedCompletion =
      typeof project.indexSummary.planCompletionPercent === 'number'
        ? project.indexSummary.planCompletionPercent
        : project.indexSummary.hasLessonPlan
        ? 100
        : 40;
    const lightAlerts: LessonTaskAlert[] = [];
    if (scheduleInfo.status === 'imminent' || scheduleInfo.status === 'today') {
      lightAlerts.push({
        id: 'schedule_approaching',
        severity: 'urgent',
        category: 'schedule',
        title: isRtl
          ? `تنبيه التقويم التربوي: ${scheduleInfo.humanLabel}`
          : `Calendar Alert: ${scheduleInfo.humanLabel}`,
        detail: isRtl
          ? `موعد حصة «${project.title}» (${scheduleInfo.formattedDateTime}).`
          : `Session “${project.title}” (${scheduleInfo.formattedDateTime}).`,
        actionTarget: 'schedule',
        actionLabel: isRtl ? 'تعديل الموعد' : 'Edit Schedule',
      });
    } else if (scheduleInfo.status === 'tomorrow') {
      lightAlerts.push({
        id: 'schedule_tomorrow',
        severity: 'info',
        category: 'schedule',
        title: isRtl
          ? `تذكير التقويم التربوي: الحصة غدًا (${scheduleInfo.formattedDateTime})`
          : `Calendar Reminder: Class Tomorrow (${scheduleInfo.formattedDateTime})`,
        detail: isRtl ? 'خطة الدرس جاهزة لحصة الغد.' : 'Lesson is scheduled for tomorrow.',
        actionTarget: 'schedule',
        actionLabel: isRtl ? 'عرض التقويم' : 'Schedule',
      });
    }
    return {
      alerts: lightAlerts,
      completionPercent: cachedCompletion,
      scheduleInfo,
    };
  }

  const prep = resolveOfficialPrepForm(project);
  const alerts: LessonTaskAlert[] = [];

  let totalChecks = 0;
  let passedChecks = 0;

  // 1. Metadata checks
  totalChecks += 2;
  const hasCoreMeta =
    Boolean(prep.lessonTitle?.trim()) &&
    Boolean(prep.subject?.trim()) &&
    Boolean(prep.grade?.trim());
  if (hasCoreMeta) {
    passedChecks += 1;
  } else {
    alerts.push({
      id: 'missing_meta',
      severity: 'warning',
      category: 'incomplete_plan',
      title: isRtl ? 'بيانات الترويسة غير مكتملة' : 'Lesson header metadata incomplete',
      detail: isRtl
        ? 'تأكد من استكمال اسم المادة والصف وعنوان الدرس في أعلى ورقة التحضير.'
        : 'Complete subject, grade, and lesson title in the preparation header.',
      actionTarget: 'meta',
      actionLabel: isRtl ? 'إكمال البيانات' : 'Complete Header',
    });
  }

  const hasThinkingLevel = Boolean(prep.thinkingLevel?.trim() && prep.thinkingLevel.trim().length >= 3);
  if (hasThinkingLevel) {
    passedChecks += 1;
  } else {
    alerts.push({
      id: 'missing_thinking_level',
      severity: 'warning',
      category: 'incomplete_plan',
      title: isRtl ? 'مستوى التفكير (تصنيف بلوم) غير محدد' : 'Thinking level (Bloom) not specified',
      detail: isRtl
        ? 'حدّد مستويات التفكير المستهدفة في أعلى ورقة التحضير لربطها بالأهداف.'
        : 'Specify the targeted Bloom thinking levels in the lesson header.',
      actionTarget: 'meta',
      actionLabel: isRtl ? 'تحديد المستوى' : 'Set Level',
    });
  }

  // 2. Rows completeness checks (Objectives, Steps/Activities, Assessment)
  const rows = prep.rows || [];
  totalChecks += 3;
  if (rows.length === 0) {
    alerts.push({
      id: 'no_rows',
      severity: 'urgent',
      category: 'incomplete_plan',
      title: isRtl ? 'جدول خطة الدرس فارغ' : 'Lesson preparation table has no steps',
      detail: isRtl
        ? 'أضف صفًا واحدًا على الأقل يتضمن الهدف والأنشطة والتقويم.'
        : 'Add at least one row with objectives, activities, and assessment.',
      actionTarget: 'rows',
      actionLabel: isRtl ? 'إضافة صف' : 'Add Row',
    });
  } else {
    const missingObjIndices = rows
      .map((r, i) => (!r.objective?.trim() ? i + 1 : null))
      .filter((n): n is number => n !== null);
    if (missingObjIndices.length === 0) {
      passedChecks += 1;
    } else {
      alerts.push({
        id: 'missing_objectives',
        severity: 'urgent',
        category: 'incomplete_plan',
        title: isRtl
          ? `أهداف سلوكية ناقصة في الصف (${missingObjIndices.join('، ')})`
          : `Missing objectives in row(s) ${missingObjIndices.join(', ')}`,
        detail: isRtl
          ? 'صُغ هدفًا سلوكيًا قابلًا للقياس لكل مرحلة لضمان وضوح مخرجات الحصة.'
          : 'Write a measurable learning objective for each stage row.',
        actionTarget: 'rows',
        actionLabel: isRtl ? 'تعديل الأهداف' : 'Fix Objectives',
      });
    }

    const missingStepsIndices = rows
      .map((r, i) => (!r.stepsAndActivities?.trim() ? i + 1 : null))
      .filter((n): n is number => n !== null);
    if (missingStepsIndices.length === 0) {
      passedChecks += 1;
    } else {
      alerts.push({
        id: 'missing_activities',
        severity: 'urgent',
        category: 'incomplete_plan',
        title: isRtl
          ? `الخطوات والأنشطة غير مكتملة في الصف (${missingStepsIndices.join('، ')})`
          : `Missing steps & activities in row(s) ${missingStepsIndices.join(', ')}`,
        detail: isRtl
          ? 'حدّد الأنشطة الصفية وخطوات المعلم والمتعلم قبل دخول الحصة.'
          : 'Describe classroom steps and student activities for every stage.',
        actionTarget: 'rows',
        actionLabel: isRtl ? 'إكمال الأنشطة' : 'Edit Steps',
      });
    }

    const missingAssessIndices = rows
      .map((r, i) => (!r.assessment?.trim() ? i + 1 : null))
      .filter((n): n is number => n !== null);
    if (missingAssessIndices.length === 0) {
      passedChecks += 1;
    } else {
      alerts.push({
        id: 'missing_assessment',
        severity: 'warning',
        category: 'incomplete_plan',
        title: isRtl
          ? `التقويم المرحلي ناقص في الصف (${missingAssessIndices.join('، ')})`
          : `Missing formative assessment in row(s) ${missingAssessIndices.join(', ')}`,
        detail: isRtl
          ? 'أضف سؤال تحقق أو نشاط تقويم يقيس تحقيق الهدف في هذا الصف.'
          : 'Add a quick check or assessment task aligned to this row’s objective.',
        actionTarget: 'rows',
        actionLabel: isRtl ? 'إضافة تقويم' : 'Add Assessment',
      });
    }
  }

  // 3. Time distribution check
  totalChecks += 1;
  const totalMinutes = rows.reduce((sum, r) => sum + (Number(r.minutes) || 0), 0);
  if (totalMinutes === prep.durationMinutes && prep.durationMinutes > 0) {
    passedChecks += 1;
  } else {
    const diff = prep.durationMinutes - totalMinutes;
    alerts.push({
      id: 'time_mismatch',
      severity: 'warning',
      category: 'timing',
      title: isRtl
        ? `توزيع الوقت غير مطابق (${totalMinutes} من ${prep.durationMinutes} دقيقة)`
        : `Time distribution mismatch (${totalMinutes} / ${prep.durationMinutes} min)`,
      detail:
        diff > 0
          ? isRtl
            ? `يتبقى ${diff} دقيقة غير موزّعة في جدول خطة الدرس.`
            : `${diff} minutes are still unallocated in your lesson plan.`
          : isRtl
          ? `مجموع الأنشطة يتجاوز مدة الحصة بـ ${Math.abs(diff)} دقيقة.`
          : `Activities exceed class duration by ${Math.abs(diff)} minutes.`,
      actionTarget: 'rows',
      actionLabel: isRtl ? 'مراجعة التوقيت' : 'Adjust Timing',
    });
  }

  // 4. Homework & Teacher Notes check
  totalChecks += 1;
  const hasHomework = (prep.homeworkActivities || []).some((line) => line.trim().length > 0);
  const hasTeacherNotes = (prep.teacherNotes || []).some((line) => line.trim().length > 0);
  if (hasHomework && hasTeacherNotes) {
    passedChecks += 1;
  } else {
    alerts.push({
      id: 'missing_closing',
      severity: 'warning',
      category: 'incomplete_plan',
      title: !hasHomework
        ? isRtl
          ? 'الأنشطة البيتية غير مكتملة'
          : 'Homework activities are empty'
        : isRtl
        ? 'ملاحظات المعلم التنفيذية غير مكتملة'
        : 'Teacher implementation notes are empty',
      detail: isRtl
        ? 'أضف الأنشطة البيتية وملاحظات المعلم في أسفل نموذج التحضير لاكتمال الورقة.'
        : 'Fill in homework activities and teacher notes at the bottom of the sheet.',
      actionTarget: 'closing',
      actionLabel: isRtl ? 'إكمال القسم الختامي' : 'Complete Bottom Section',
    });
  }

  // 5. Schedule proximity reminder (based on Educational Calendar)
  if (scheduleInfo.status === 'imminent' || scheduleInfo.status === 'today') {
    alerts.unshift({
      id: 'schedule_approaching',
      severity: 'urgent',
      category: 'schedule',
      title: isRtl
        ? `تنبيه التقويم التربوي: ${scheduleInfo.humanLabel}`
        : `Calendar Alert: ${scheduleInfo.humanLabel}`,
      detail: isRtl
        ? `موعد حصة «${project.title}» (${scheduleInfo.formattedDateTime})${
            project.scheduledSession?.className ? ` · ${project.scheduledSession.className}` : ''
          }.${alerts.length > 0 ? ` يُنصح بإكمال ${alerts.length} مهام متبقية قبل بدء الحصة.` : ' الخطة مكتملة وجاهزة للدخول إلى الصف!'}`
        : `Session “${project.title}” (${scheduleInfo.formattedDateTime}).${
            alerts.length > 0 ? ` Complete ${alerts.length} pending item(s) before class.` : ' Plan is complete and ready!'
          }`,
      actionTarget: 'schedule',
      actionLabel: isRtl ? 'تعديل الموعد' : 'Edit Schedule',
    });
  } else if (scheduleInfo.status === 'tomorrow') {
    alerts.unshift({
      id: 'schedule_tomorrow',
      severity: 'info',
      category: 'schedule',
      title: isRtl
        ? `تذكير التقويم التربوي: الحصة غدًا (${scheduleInfo.formattedDateTime})`
        : `Calendar Reminder: Class Tomorrow (${scheduleInfo.formattedDateTime})`,
      detail: isRtl
        ? alerts.length > 0
          ? `تبقّت ${alerts.length} مهام لإكمال التحضير قبل حصة الغد.`
          : 'خطة الدرس مكتملة وجاهزة لحصة الغد.'
        : alerts.length > 0
        ? `${alerts.length} item(s) remaining before tomorrow’s class.`
        : 'Your lesson plan is complete and ready for tomorrow.',
      actionTarget: 'schedule',
      actionLabel: isRtl ? 'عرض التقويم' : 'Schedule',
    });
  }

  // 6. Unverified source/religious claims check
  const pendingReviewCount =
    (project.analysis?.quotes || []).filter((q) => q.requiresTeacherReview).length +
    (project.analysis?.unreadablePages || []).length;
  if (pendingReviewCount > 0) {
    alerts.push({
      id: 'pending_verification',
      severity: 'info',
      category: 'verification',
      title: isRtl
        ? `توجد ${pendingReviewCount} نقاط تحتاج مراجعة وتوثيق`
        : `${pendingReviewCount} item(s) need source verification`,
      detail: isRtl
        ? 'راجع شواهد ونصوص الدرس في تبويب «التحقق والتدقيق» للتأكد من دقتها.'
        : 'Check flagged source references in the Verification tab.',
      actionTarget: 'audit',
      actionLabel: isRtl ? 'مراجعة التوثيق' : 'Review Audit',
    });
  }

  const completionPercent =
    totalChecks > 0 ? Math.round((passedChecks / totalChecks) * 100) : 100;

  return { alerts, completionPercent, scheduleInfo };
}
