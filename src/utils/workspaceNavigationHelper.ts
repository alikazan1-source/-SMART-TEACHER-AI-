import type { LessonProject } from '../types/lesson';

/**
 * Resolves the richest project object available immediately in memory so clicking
 * "Open in Workspace" transitions at 0ms without blocking on Firestore network hydration.
 */
export function resolveInstantWorkspaceProject(
  clickedProject: LessonProject,
  inMemoryProjects: LessonProject[],
  fallbackFullProject?: LessonProject | null
): {
  instantProject: LessonProject;
  needsBackgroundHydration: boolean;
} {
  const existingFull = inMemoryProjects.find(
    (p) => p.id === clickedProject.id && !p.isLightweightIndex
  );
  if (existingFull) {
    return {
      instantProject: existingFull,
      needsBackgroundHydration: false,
    };
  }

  if (fallbackFullProject && !fallbackFullProject.isLightweightIndex) {
    return {
      instantProject: fallbackFullProject,
      needsBackgroundHydration: Boolean(clickedProject.isLightweightIndex),
    };
  }

  return {
    instantProject: clickedProject,
    needsBackgroundHydration: Boolean(clickedProject.isLightweightIndex),
  };
}

/**
 * Monotonic request guard ensuring out-of-order async cloud hydrations can never
 * overwrite a newer workspace selection or reopen a workspace after closing it.
 */
export interface WorkspaceOpenGuard {
  begin: (projectId: string) => number;
  cancel: () => void;
  isCurrent: (token: number, projectId?: string) => boolean;
}

export function createWorkspaceOpenGuard(): WorkspaceOpenGuard {
  let latestToken = 0;
  let latestProjectId: string | null = null;

  return {
    begin(projectId: string) {
      latestToken += 1;
      latestProjectId = projectId;
      return latestToken;
    },
    cancel() {
      latestToken += 1;
      latestProjectId = null;
    },
    isCurrent(token: number, projectId?: string) {
      if (token !== latestToken) return false;
      if (projectId !== undefined && latestProjectId !== projectId) return false;
      return true;
    },
  };
}
