import { describe, expect, it, vi } from 'vitest';
import type { LessonProject } from '../src/types/lesson';
import {
  getAdaptiveCategoryItemLimit,
  getAdaptiveLibraryBatchSize,
  getProjectSearchHaystack,
  isLowEndOrMobileDevice,
  scheduleIdleWork,
  sliceGroupedProjectsByLimit,
} from '../src/utils/libraryPerformance';

function makeMockProject(overrides: Partial<LessonProject> = {}): LessonProject {
  return {
    id: overrides.id ?? 'p-1',
    ownerId: 'u-1',
    title: overrides.title ?? 'قواعد اللغة العربية',
    subject: overrides.subject ?? 'اللغة العربية',
    stage: overrides.stage ?? 'المرحلة المتوسطة',
    grade: overrides.grade ?? 'الأول المتوسط',
    semester: overrides.semester ?? 'الفصل الأول',
    durationMinutes: 40,
    language: 'ar',
    status: 'ready',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-02T00:00:00Z',
    ...overrides,
  } as LessonProject;
}

describe('libraryPerformance utilities', () => {
  it('detects mobile and low-end devices accurately for adaptive batching', () => {
    expect(isLowEndOrMobileDevice({ viewportWidth: 375, hardwareConcurrency: 8, deviceMemory: 8 })).toBe(true);
    expect(isLowEndOrMobileDevice({ viewportWidth: 1280, hardwareConcurrency: 2, deviceMemory: 8 })).toBe(true);
    expect(isLowEndOrMobileDevice({ viewportWidth: 1280, hardwareConcurrency: 8, deviceMemory: 2 })).toBe(true);
    expect(isLowEndOrMobileDevice({ viewportWidth: 1280, hardwareConcurrency: 8, deviceMemory: 8, saveData: true })).toBe(true);
    expect(isLowEndOrMobileDevice({ viewportWidth: 1280, hardwareConcurrency: 8, deviceMemory: 8, prefersReducedMotion: true })).toBe(true);
    expect(isLowEndOrMobileDevice({ viewportWidth: 1280, hardwareConcurrency: 8, deviceMemory: 8 })).toBe(false);
  });

  it('returns smaller initial batch sizes on mobile/low-end vs desktop', () => {
    const mobileHints = { viewportWidth: 390, hardwareConcurrency: 4, deviceMemory: 3 };
    const desktopHints = { viewportWidth: 1440, hardwareConcurrency: 8, deviceMemory: 16 };

    expect(getAdaptiveLibraryBatchSize(mobileHints)).toBe(12);
    expect(getAdaptiveLibraryBatchSize(desktopHints)).toBe(20);
    expect(getAdaptiveCategoryItemLimit(mobileHints)).toBe(6);
    expect(getAdaptiveCategoryItemLimit(desktopHints)).toBe(9);
  });

  it('slices grouped-by-grade lessons up to the total render budget without dropping metadata', () => {
    const groups: Array<[string, string[]]> = [
      ['الأول المتوسط', ['a1', 'a2', 'a3', 'a4']],
      ['الثاني المتوسط', ['b1', 'b2', 'b3']],
      ['الثالث المتوسط', ['c1', 'c2']],
    ];

    const sliced = sliceGroupedProjectsByLimit(groups, 5);
    expect(sliced.totalCount).toBe(9);
    expect(sliced.renderedCount).toBe(5);
    expect(sliced.remainingCount).toBe(4);
    expect(sliced.groups).toEqual([
      { groupKey: 'الأول المتوسط', totalCount: 4, items: ['a1', 'a2', 'a3', 'a4'] },
      { groupKey: 'الثاني المتوسط', totalCount: 3, items: ['b1'] },
    ]);

    const full = sliceGroupedProjectsByLimit(groups, 20);
    expect(full.renderedCount).toBe(9);
    expect(full.remainingCount).toBe(0);
    expect(full.groups).toHaveLength(3);
  });

  it('builds and caches lowercase search haystacks per project object', () => {
    const project = makeMockProject({
      title: 'Photosynthesis Basics',
      subject: 'Science',
      grade: 'Grade 7',
      stage: 'Middle School',
      semester: 'Term 1',
    });

    const first = getProjectSearchHaystack(project);
    const second = getProjectSearchHaystack(project);

    expect(first).toBe(second);
    expect(first).toContain('photosynthesis basics');
    expect(first).toContain('science');
    expect(first).toContain('grade 7');
    expect(first).toContain('term 1');
  });

  it('schedules and cancels idle background tasks cleanly', () => {
    vi.useFakeTimers();
    const fn = vi.fn();
    const cancel = scheduleIdleWork(fn, 100);
    cancel();
    vi.advanceTimersByTime(300);
    expect(fn).not.toHaveBeenCalled();

    const fn2 = vi.fn();
    scheduleIdleWork(fn2, 100);
    vi.advanceTimersByTime(200);
    expect(fn2).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
});
