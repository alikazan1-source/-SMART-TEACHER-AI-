import type { LessonProject } from '../types/lesson';

export interface DevicePerformanceHints {
  viewportWidth?: number;
  hardwareConcurrency?: number;
  deviceMemory?: number;
  prefersReducedMotion?: boolean;
  saveData?: boolean;
}

interface NavigatorConnectionLike {
  saveData?: boolean;
  effectiveType?: string;
}

interface ExtendedNavigator extends Navigator {
  deviceMemory?: number;
  connection?: NavigatorConnectionLike;
}

export function readRuntimeDeviceHints(): DevicePerformanceHints {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {};
  }
  const nav = navigator as ExtendedNavigator;
  const prefersReducedMotion =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false;
  return {
    viewportWidth: window.innerWidth,
    hardwareConcurrency: typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : undefined,
    deviceMemory: typeof nav.deviceMemory === 'number' ? nav.deviceMemory : undefined,
    prefersReducedMotion,
    saveData: Boolean(nav.connection?.saveData),
  };
}

/**
 * Detects mobile viewports or resource-constrained devices (low CPU cores, low RAM,
 * Data Saver, or reduced-motion preference) so we can render smaller initial batches
 * and skip heavy speculative work.
 */
export function isLowEndOrMobileDevice(hints?: DevicePerformanceHints): boolean {
  const h = hints ?? readRuntimeDeviceHints();
  if (typeof h.viewportWidth === 'number' && h.viewportWidth < 768) return true;
  if (typeof h.hardwareConcurrency === 'number' && h.hardwareConcurrency > 0 && h.hardwareConcurrency <= 4) {
    return true;
  }
  if (typeof h.deviceMemory === 'number' && h.deviceMemory > 0 && h.deviceMemory <= 4) {
    return true;
  }
  if (h.saveData || h.prefersReducedMotion) return true;
  return false;
}

export function isDataSaverOrSlowConnection(): boolean {
  if (typeof navigator === 'undefined') return false;
  const conn = (navigator as ExtendedNavigator).connection;
  if (!conn) return false;
  if (conn.saveData) return true;
  return conn.effectiveType === 'slow-2g' || conn.effectiveType === '2g';
}

export function getAdaptiveLibraryBatchSize(hints?: DevicePerformanceHints): number {
  return isLowEndOrMobileDevice(hints) ? 12 : 20;
}

export function getAdaptiveCategoryItemLimit(hints?: DevicePerformanceHints): number {
  return isLowEndOrMobileDevice(hints) ? 6 : 9;
}

export interface SlicedProjectGroup<T> {
  groupKey: string;
  totalCount: number;
  items: T[];
}

export interface SlicedGroupsResult<T> {
  groups: SlicedProjectGroup<T>[];
  renderedCount: number;
  totalCount: number;
  remainingCount: number;
}

/**
 * Slices grouped-by-grade lesson arrays up to a total rendered item budget so
 * grouped mode never mounts hundreds of DOM rows simultaneously on mobile.
 */
export function sliceGroupedProjectsByLimit<T>(
  entries: ReadonlyArray<readonly [string, ReadonlyArray<T>]>,
  limit: number
): SlicedGroupsResult<T> {
  const safeLimit = Math.max(0, Math.floor(limit));
  let totalCount = 0;
  for (const [, list] of entries) {
    totalCount += list.length;
  }

  let budget = safeLimit;
  let renderedCount = 0;
  const groups: SlicedProjectGroup<T>[] = [];

  for (const [groupKey, list] of entries) {
    if (budget <= 0) break;
    if (list.length === 0) continue;
    const take = Math.min(list.length, budget);
    groups.push({
      groupKey,
      totalCount: list.length,
      items: list.slice(0, take),
    });
    budget -= take;
    renderedCount += take;
  }

  return {
    groups,
    renderedCount,
    totalCount,
    remainingCount: Math.max(0, totalCount - renderedCount),
  };
}

const searchHaystackCache = new WeakMap<LessonProject, string>();

/**
 * Builds and WeakMap-caches a normalized lowercase search string per project object,
 * avoiding repeated string allocations on every keystroke across large libraries.
 */
export function getProjectSearchHaystack(project: LessonProject): string {
  const cached = searchHaystackCache.get(project);
  if (cached !== undefined) return cached;
  const normalized = [
    project.title || '',
    project.subject || '',
    project.grade || '',
    project.stage || '',
    project.semester || '',
  ]
    .join('\n')
    .toLowerCase();
  searchHaystackCache.set(project, normalized);
  return normalized;
}

/**
 * Schedules non-urgent background work (such as offline cache serialization) outside
 * the active input/paint frame so weak mobile phones stay responsive during scrolling.
 */
export function scheduleIdleWork(task: () => void, timeoutMs: number = 1200): () => void {
  if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(
      () => {
        task();
      },
      { timeout: timeoutMs }
    );
    return () => {
      if (typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(id);
      }
    };
  }
  const timer = setTimeout(task, Math.min(timeoutMs, 180));
  return () => clearTimeout(timer);
}
