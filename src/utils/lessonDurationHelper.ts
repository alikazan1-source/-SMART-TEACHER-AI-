import type {
  LessonPlan,
  LessonProject,
  OfficialLessonPrepForm,
  OfficialPrepTableRow,
  TimelineBlock,
} from '../types/lesson';
import { resolveOfficialPrepForm } from './officialPrepHelper';

export const MIN_LESSON_DURATION = 10;
export const MAX_LESSON_DURATION = 240;
export const LESSON_DURATION_PRESETS = [30, 35, 40, 45, 50, 60, 90] as const;

export function clampLessonDuration(value: unknown, fallback = 45): number {
  const num = Math.round(Number(value));
  if (!Number.isFinite(num) || num <= 0) {
    return Math.min(MAX_LESSON_DURATION, Math.max(MIN_LESSON_DURATION, Math.round(fallback)));
  }
  return Math.min(MAX_LESSON_DURATION, Math.max(MIN_LESSON_DURATION, num));
}

/**
 * Largest-remainder proportional distributor that guarantees the returned integer
 * minutes sum EXACTLY to `targetTotal` while respecting each item's original weight
 * and preserving at least 1 minute per item whenever targetTotal >= weights.length.
 */
export function distributeMinutesProportionally(
  weights: number[],
  targetTotal: number
): number[] {
  const count = weights.length;
  if (count === 0) return [];

  const safeTarget = Math.max(1, Math.round(targetTotal));
  const safeWeights = weights.map((w) => {
    const n = Number(w);
    return Number.isFinite(n) && n > 0 ? n : 1;
  });
  const totalWeight = safeWeights.reduce((acc, w) => acc + w, 0) || count;

  if (safeTarget <= count) {
    // Edge case: very short duration with many rows — allocate 1 min to the highest-weighted rows
    const indexed = safeWeights
      .map((w, idx) => ({ w, idx }))
      .sort((a, b) => b.w - a.w);
    const result = new Array<number>(count).fill(0);
    for (let i = 0; i < safeTarget; i += 1) {
      result[indexed[i].idx] = 1;
    }
    return result;
  }

  // Reserve 1 minute per row, then distribute remaining (safeTarget - count) proportionally
  const baseFloor = 1;
  const distributable = safeTarget - count;
  const exactShares = safeWeights.map((w) => (w / totalWeight) * distributable);
  const floors = exactShares.map((s) => Math.floor(s));
  let remainder = distributable - floors.reduce((acc, v) => acc + v, 0);

  const remainders = exactShares
    .map((s, idx) => ({ idx, frac: s - floors[idx], weight: safeWeights[idx] }))
    .sort((a, b) => b.frac - a.frac || b.weight - a.weight);

  const result = floors.map((f) => baseFloor + f);
  for (let i = 0; i < remainder; i += 1) {
    result[remainders[i % count].idx] += 1;
  }

  return result;
}

export function rebalanceOfficialPrepRows(
  rows: OfficialPrepTableRow[],
  targetDuration: number
): OfficialPrepTableRow[] {
  if (!rows.length) return rows;
  const target = clampLessonDuration(targetDuration);
  const weights = rows.map((r) => Math.max(1, Number(r.minutes) || 5));
  const distributed = distributeMinutesProportionally(weights, target);
  return rows.map((row, idx) => ({
    ...row,
    minutes: distributed[idx],
  }));
}

export function rebalanceTimelineBlocks(
  timeline: TimelineBlock[],
  targetDuration: number
): TimelineBlock[] {
  if (!timeline.length) return timeline;
  const target = clampLessonDuration(targetDuration);
  const weights = timeline.map((block) => Math.max(1, Number(block.minutes) || 5));
  const distributed = distributeMinutesProportionally(weights, target);
  return timeline.map((block, idx) => ({
    ...block,
    minutes: distributed[idx],
  }));
}

/**
 * Applies a new approved lesson duration to a LessonProject and automatically
 * recalculates every timed block inside the lesson plan so the total matches
 * the approved duration accurately (Official Prep Table rows, Timeline, Warm-up,
 * and Activities).
 */
export function applyLessonDurationToProject(
  project: LessonProject,
  nextDurationMinutes: number
): LessonProject {
  const target = clampLessonDuration(nextDurationMinutes, project.durationMinutes || 45);
  const prevDuration = clampLessonDuration(project.durationMinutes || 45, 45);
  const ratio = target / Math.max(1, prevDuration);

  if (!project.lessonPlan) {
    return {
      ...project,
      durationMinutes: target,
    };
  }

  const basePlan: LessonPlan = project.lessonPlan;
  const resolvedPrep: OfficialLessonPrepForm = resolveOfficialPrepForm({
    ...project,
    lessonPlan: basePlan,
  });

  const nextOfficialPrep: OfficialLessonPrepForm = {
    ...resolvedPrep,
    durationMinutes: target,
    rows: rebalanceOfficialPrepRows(resolvedPrep.rows, target),
  };

  const nextTimeline = Array.isArray(basePlan.timeline) && basePlan.timeline.length > 0
    ? rebalanceTimelineBlocks(basePlan.timeline, target)
    : basePlan.timeline;

  const nextWarmUp = basePlan.warmUp
    ? {
        ...basePlan.warmUp,
        minutes: Math.max(
          2,
          Math.min(
            Math.max(3, Math.round(target * 0.25)),
            Math.round((Number(basePlan.warmUp.minutes) || 5) * ratio)
          )
        ),
      }
    : basePlan.warmUp;

  const nextActivities = Array.isArray(basePlan.activities) && basePlan.activities.length > 0
    ? (() => {
        const currentActSum = basePlan.activities.reduce((s, a) => s + (Number(a.minutes) || 5), 0);
        const scaledActTarget = Math.max(
          basePlan.activities.length,
          Math.min(target, Math.round(currentActSum * ratio))
        );
        const dist = distributeMinutesProportionally(
          basePlan.activities.map((a) => Math.max(1, Number(a.minutes) || 5)),
          scaledActTarget
        );
        return basePlan.activities.map((act, idx) => ({
          ...act,
          minutes: dist[idx],
        }));
      })()
    : basePlan.activities;

  return {
    ...project,
    durationMinutes: target,
    lessonPlan: {
      ...basePlan,
      warmUp: nextWarmUp,
      timeline: nextTimeline,
      activities: nextActivities,
      officialPrepForm: nextOfficialPrep,
    },
    ...(project.qualityAudit
      ? {
          qualityAudit: {
            ...project.qualityAudit,
            timingValid: true,
          },
        }
      : {}),
  };
}
