import type { LessonProject, LessonScheduleMeta } from '../types/lesson';
import { ACADEMIC_CALENDAR_MILESTONES } from './taskReminderService';

export interface SubjectWeeklyPlanConfig {
  subject: string;
  weeklyPeriods: number; // 1..7 periods per week
  defaultTime: string; // HH:mm
  enabled: boolean;
}

export interface AnnualPlannerSettings {
  semesterLabel: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  teachingDays: number[]; // 0=Sun .. 6=Sat
  holidayDates: string[]; // YYYY-MM-DD[]
  scope: 'unscheduled_only' | 'all_lessons';
  orderMode: 'chronological' | 'title_order';
  subjectConfigs: Record<string, SubjectWeeklyPlanConfig>;
}

export interface PlannedLessonSlot {
  project: LessonProject;
  subject: string;
  weekNumber: number;
  weekStartDate: string;
  date: string; // YYYY-MM-DD
  weekdayIndex: number;
  time: string; // HH:mm
  scheduleMeta: LessonScheduleMeta;
  previousDate?: string;
}

export interface PlannedWeekGroup {
  weekNumber: number;
  weekStartDate: string;
  weekEndDate: string;
  slots: PlannedLessonSlot[];
}

export interface SubjectDistributionSummary {
  subject: string;
  totalLessons: number;
  plannedLessons: number;
  overflowLessons: number;
  weeklyPeriods: number;
  weeksNeeded: number;
  firstDate?: string;
  lastDate?: string;
}

export interface AnnualDistributionPlan {
  slots: PlannedLessonSlot[];
  overflowProjects: LessonProject[];
  weekGroups: PlannedWeekGroup[];
  subjectSummaries: SubjectDistributionSummary[];
  totalWeeksInRange: number;
  totalWeeksUsed: number;
  recommendedEndDate?: string;
}

const STORAGE_KEY = 'smart_teacher_annual_planner_v1';

const DEFAULT_PERIOD_TIMES = [
  '08:00',
  '09:00',
  '10:00',
  '11:00',
  '12:00',
  '13:00',
  '08:45',
  '09:45',
];

export function toIsoDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseIsoDateLocal(dateStr: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateStr || '').trim());
  if (!match) return null;
  const d = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 0, 0, 0, 0);
  return Number.isNaN(d.getTime()) ? null : d;
}

function addDaysLocal(d: Date, days: number): Date {
  const next = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  next.setDate(next.getDate() + days);
  return next;
}

function getNextSunday(from: Date): Date {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const delta = (7 - d.getDay()) % 7;
  d.setDate(d.getDate() + (delta === 0 ? 0 : delta));
  return d;
}

export function getDefaultAnnualPlannerSettings(
  projects: LessonProject[],
  isRtl: boolean
): AnnualPlannerSettings {
  const start = getNextSunday(new Date());
  const end = addDaysLocal(start, 14 * 7 - 1); // 14-week semester default

  const subjects = extractDistinctSubjects(projects);
  const subjectConfigs: Record<string, SubjectWeeklyPlanConfig> = {};
  subjects.forEach((subj, idx) => {
    subjectConfigs[subj] = {
      subject: subj,
      weeklyPeriods: 2,
      defaultTime: DEFAULT_PERIOD_TIMES[idx % DEFAULT_PERIOD_TIMES.length],
      enabled: true,
    };
  });

  return {
    semesterLabel: isRtl ? 'الفصل الدراسي الأول' : 'Semester 1',
    startDate: toIsoDateKey(start),
    endDate: toIsoDateKey(end),
    teachingDays: [0, 1, 2, 3, 4], // Sun–Thu default
    holidayDates: [],
    scope: 'all_lessons',
    orderMode: 'chronological',
    subjectConfigs,
  };
}

export function extractDistinctSubjects(projects: LessonProject[]): string[] {
  const seen = new Set<string>();
  const list: string[] = [];
  for (const p of projects) {
    const label = (p.subject || '').trim() || 'عام';
    if (!seen.has(label)) {
      seen.add(label);
      list.push(label);
    }
  }
  return list;
}

export function loadSavedAnnualPlannerSettings(
  projects: LessonProject[],
  isRtl: boolean
): AnnualPlannerSettings {
  const defaults = getDefaultAnnualPlannerSettings(projects, isRtl);
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<AnnualPlannerSettings>;
    const mergedSubjects: Record<string, SubjectWeeklyPlanConfig> = { ...defaults.subjectConfigs };
    if (parsed.subjectConfigs && typeof parsed.subjectConfigs === 'object') {
      for (const [subj, cfg] of Object.entries(parsed.subjectConfigs)) {
        if (!cfg || typeof cfg !== 'object') continue;
        mergedSubjects[subj] = {
          subject: subj,
          weeklyPeriods: Math.max(1, Math.min(7, Math.round(Number(cfg.weeklyPeriods) || 2))),
          defaultTime:
            typeof cfg.defaultTime === 'string' && /^\d{2}:\d{2}$/.test(cfg.defaultTime)
              ? cfg.defaultTime
              : defaults.subjectConfigs[subj]?.defaultTime || '08:00',
          enabled: cfg.enabled !== false,
        };
      }
    }
    return {
      semesterLabel:
        typeof parsed.semesterLabel === 'string' && parsed.semesterLabel.trim()
          ? parsed.semesterLabel.trim()
          : defaults.semesterLabel,
      startDate:
        typeof parsed.startDate === 'string' && parseIsoDateLocal(parsed.startDate)
          ? parsed.startDate
          : defaults.startDate,
      endDate:
        typeof parsed.endDate === 'string' && parseIsoDateLocal(parsed.endDate)
          ? parsed.endDate
          : defaults.endDate,
      teachingDays:
        Array.isArray(parsed.teachingDays) && parsed.teachingDays.length > 0
          ? Array.from(
              new Set(
                parsed.teachingDays
                  .map((n) => Number(n))
                  .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6)
              )
            ).sort((a, b) => a - b)
          : defaults.teachingDays,
      holidayDates: Array.isArray(parsed.holidayDates)
        ? parsed.holidayDates.filter((d): d is string => typeof d === 'string' && Boolean(parseIsoDateLocal(d)))
        : [],
      scope: parsed.scope === 'unscheduled_only' ? 'unscheduled_only' : 'all_lessons',
      orderMode: parsed.orderMode === 'title_order' ? 'title_order' : 'chronological',
      subjectConfigs: mergedSubjects,
    };
  } catch {
    return defaults;
  }
}

export function saveAnnualPlannerSettings(settings: AnnualPlannerSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore quota issues
  }
}

/**
 * Picks `count` evenly spaced dates from a week's available teaching dates so a subject's
 * weekly periods are nicely spread across the week (e.g., Sun & Tue rather than Sun & Mon).
 */
function pickBalancedSlotsInWeek(
  weekDates: Date[],
  periodsNeeded: number,
  subjectOffset: number
): Date[] {
  if (weekDates.length === 0 || periodsNeeded <= 0) return [];
  const count = Math.min(periodsNeeded, weekDates.length);
  if (count === weekDates.length) {
    return weekDates.slice();
  }
  const chosenIndices = new Set<number>();
  const step = weekDates.length / count;
  for (let i = 0; i < count; i++) {
    const rawIdx = Math.floor(i * step + (subjectOffset % Math.max(1, Math.floor(step)))) % weekDates.length;
    let idx = rawIdx;
    while (chosenIndices.has(idx)) {
      idx = (idx + 1) % weekDates.length;
    }
    chosenIndices.add(idx);
  }
  return Array.from(chosenIndices)
    .sort((a, b) => a - b)
    .map((idx) => weekDates[idx]);
}

function getCreatedTimestamp(proj: LessonProject): number {
  const raw = proj.createdAt as { seconds?: number; toMillis?: () => number } | string | number | undefined;
  if (!raw) return 0;
  if (typeof raw === 'number') return raw;
  if (typeof raw === 'string') {
    const t = Date.parse(raw);
    return Number.isNaN(t) ? 0 : t;
  }
  if (typeof raw === 'object') {
    if (typeof raw.toMillis === 'function') return raw.toMillis();
    if (typeof raw.seconds === 'number') return raw.seconds * 1000;
  }
  return 0;
}

function pickMilestoneForProgress(progressRatio: number): string {
  if (progressRatio <= 0.15) return ACADEMIC_CALENDAR_MILESTONES[0]?.id || 'week_start';
  if (progressRatio >= 0.42 && progressRatio <= 0.58) {
    return ACADEMIC_CALENDAR_MILESTONES[2]?.id || ACADEMIC_CALENDAR_MILESTONES[0]?.id || 'midterm_review';
  }
  if (progressRatio >= 0.85) {
    return ACADEMIC_CALENDAR_MILESTONES[4]?.id || ACADEMIC_CALENDAR_MILESTONES[0]?.id || 'final_prep';
  }
  return ACADEMIC_CALENDAR_MILESTONES[1]?.id || ACADEMIC_CALENDAR_MILESTONES[0]?.id || 'unit_delivery';
}

/**
 * Deterministically distributes uploaded lessons across the academic semester calendar
 * according to each subject's weekly period allocation, active teaching weekdays, and holidays.
 */
export function generateAnnualDistributionPlan(
  projects: LessonProject[],
  settings: AnnualPlannerSettings
): AnnualDistributionPlan {
  const start = parseIsoDateLocal(settings.startDate) || getNextSunday(new Date());
  const parsedEnd = parseIsoDateLocal(settings.endDate);
  const end =
    parsedEnd && parsedEnd.getTime() >= start.getTime()
      ? parsedEnd
      : addDaysLocal(start, 14 * 7 - 1);

  const teachingDaySet = new Set(
    settings.teachingDays.length > 0 ? settings.teachingDays : [0, 1, 2, 3, 4]
  );
  const holidaySet = new Set(settings.holidayDates);

  // Build week buckets starting from the startDate in 7-day academic weeks
  const weeks: Array<{ weekNumber: number; weekStart: Date; weekEnd: Date; teachingDates: Date[] }> = [];
  let cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  let weekNum = 1;
  while (cursor.getTime() <= end.getTime() && weekNum <= 52) {
    const wStart = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate());
    const wEnd = addDaysLocal(wStart, 6);
    const clampedEnd = wEnd.getTime() > end.getTime() ? end : wEnd;
    const teachingDates: Date[] = [];
    for (let d = new Date(wStart); d.getTime() <= clampedEnd.getTime(); d = addDaysLocal(d, 1)) {
      const key = toIsoDateKey(d);
      if (teachingDaySet.has(d.getDay()) && !holidaySet.has(key)) {
        teachingDates.push(new Date(d));
      }
    }
    weeks.push({
      weekNumber: weekNum,
      weekStart: wStart,
      weekEnd: clampedEnd,
      teachingDates,
    });
    cursor = addDaysLocal(wStart, 7);
    weekNum += 1;
  }

  // Group eligible lessons by subject
  const eligible = projects.filter((p) => {
    if (p.status === 'archived') return false;
    if (settings.scope === 'unscheduled_only' && p.scheduledSession?.date) return false;
    return true;
  });

  const bySubject = new Map<string, LessonProject[]>();
  for (const p of eligible) {
    const subj = (p.subject || '').trim() || 'عام';
    const arr = bySubject.get(subj) || [];
    arr.push(p);
    bySubject.set(subj, arr);
  }

  // Sort lessons inside each subject cleanly
  bySubject.forEach((list) => {
    list.sort((a, b) => {
      if (settings.orderMode === 'title_order') {
        return a.title.localeCompare(b.title, 'ar', { numeric: true });
      }
      const ta = getCreatedTimestamp(a);
      const tb = getCreatedTimestamp(b);
      if (ta !== tb) return ta - tb;
      return a.title.localeCompare(b.title, 'ar', { numeric: true });
    });
  });

  const slots: PlannedLessonSlot[] = [];
  const overflowProjects: LessonProject[] = [];
  const subjectSummaries: SubjectDistributionSummary[] = [];

  let subjectIdx = 0;
  let maxExtraWeeksNeeded = 0;

  for (const [subject, list] of bySubject.entries()) {
    const cfg = settings.subjectConfigs[subject] || {
      subject,
      weeklyPeriods: 2,
      defaultTime: DEFAULT_PERIOD_TIMES[subjectIdx % DEFAULT_PERIOD_TIMES.length],
      enabled: true,
    };

    if (!cfg.enabled) {
      subjectIdx += 1;
      continue;
    }

    const weeklyPeriods = Math.max(1, Math.min(7, Math.round(cfg.weeklyPeriods || 2)));
    const defaultTime = cfg.defaultTime || DEFAULT_PERIOD_TIMES[subjectIdx % DEFAULT_PERIOD_TIMES.length];
    const totalForSubject = list.length;

    let lessonPointer = 0;
    let firstDate: string | undefined;
    let lastDate: string | undefined;

    for (const week of weeks) {
      if (lessonPointer >= totalForSubject) break;
      if (week.teachingDates.length === 0) continue;

      const datesForWeek = pickBalancedSlotsInWeek(week.teachingDates, weeklyPeriods, subjectIdx);
      // If weeklyPeriods exceeds available teaching days in this week, allow double periods on the last day(s)
      const expandedDates: Array<{ date: Date; periodOffset: number }> = datesForWeek.map((d) => ({
        date: d,
        periodOffset: 0,
      }));
      let extraIdx = 0;
      while (expandedDates.length < weeklyPeriods && week.teachingDates.length > 0) {
        const baseDate = week.teachingDates[extraIdx % week.teachingDates.length];
        expandedDates.push({ date: baseDate, periodOffset: Math.floor(extraIdx / week.teachingDates.length) + 1 });
        extraIdx += 1;
      }

      for (const slotSpec of expandedDates) {
        if (lessonPointer >= totalForSubject) break;
        const proj = list[lessonPointer];
        const dateKey = toIsoDateKey(slotSpec.date);

        // Offset time by +1 hour if same subject has 2 periods on the same day
        const [hhStr, mmStr] = defaultTime.split(':');
        const baseHour = Math.min(18, Math.max(6, Number(hhStr) || 8));
        const finalHour = Math.min(19, baseHour + slotSpec.periodOffset);
        const timeStr = `${String(finalHour).padStart(2, '0')}:${mmStr || '00'}`;

        const progressRatio = totalForSubject > 1 ? lessonPointer / (totalForSubject - 1) : 0;
        const scheduleMeta: LessonScheduleMeta = {
          date: dateKey,
          time: timeStr,
          className: proj.scheduledSession?.className || proj.grade || undefined,
          calendarMilestone: pickMilestoneForProgress(progressRatio),
          reminderMinutesBefore: proj.scheduledSession?.reminderMinutesBefore || 60,
        };

        slots.push({
          project: proj,
          subject,
          weekNumber: week.weekNumber,
          weekStartDate: toIsoDateKey(week.weekStart),
          date: dateKey,
          weekdayIndex: slotSpec.date.getDay(),
          time: timeStr,
          scheduleMeta,
          previousDate: proj.scheduledSession?.date,
        });

        if (!firstDate) firstDate = dateKey;
        lastDate = dateKey;
        lessonPointer += 1;
      }
    }

    const overflowCount = Math.max(0, totalForSubject - lessonPointer);
    if (overflowCount > 0) {
      for (let i = lessonPointer; i < totalForSubject; i++) {
        overflowProjects.push(list[i]);
      }
      const extraWeeks = Math.ceil(overflowCount / weeklyPeriods);
      if (extraWeeks > maxExtraWeeksNeeded) {
        maxExtraWeeksNeeded = extraWeeks;
      }
    }

    subjectSummaries.push({
      subject,
      totalLessons: totalForSubject,
      plannedLessons: lessonPointer,
      overflowLessons: overflowCount,
      weeklyPeriods,
      weeksNeeded: Math.ceil(totalForSubject / weeklyPeriods),
      firstDate,
      lastDate,
    });

    subjectIdx += 1;
  }

  // Sort all planned slots chronologically by date & time
  slots.sort((a, b) => {
    const dCmp = a.date.localeCompare(b.date);
    if (dCmp !== 0) return dCmp;
    return a.time.localeCompare(b.time);
  });

  // Group into week buckets
  const weekGroupMap = new Map<number, PlannedWeekGroup>();
  for (const s of slots) {
    const weekMeta = weeks.find((w) => w.weekNumber === s.weekNumber);
    let grp = weekGroupMap.get(s.weekNumber);
    if (!grp) {
      grp = {
        weekNumber: s.weekNumber,
        weekStartDate: weekMeta ? toIsoDateKey(weekMeta.weekStart) : s.weekStartDate,
        weekEndDate: weekMeta ? toIsoDateKey(weekMeta.weekEnd) : s.date,
        slots: [],
      };
      weekGroupMap.set(s.weekNumber, grp);
    }
    grp.slots.push(s);
  }

  const weekGroups = Array.from(weekGroupMap.values()).sort((a, b) => a.weekNumber - b.weekNumber);
  const recommendedEndDate =
    maxExtraWeeksNeeded > 0 ? toIsoDateKey(addDaysLocal(end, maxExtraWeeksNeeded * 7)) : undefined;

  return {
    slots,
    overflowProjects,
    weekGroups,
    subjectSummaries,
    totalWeeksInRange: weeks.length,
    totalWeeksUsed: weekGroups.length,
    recommendedEndDate,
  };
}
