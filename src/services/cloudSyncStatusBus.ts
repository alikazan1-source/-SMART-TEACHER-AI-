export type CloudAutoSavePhase =
  | 'synced'
  | 'saving'
  | 'pending'
  | 'offline'
  | 'queued'
  | 'error'
  | 'demo';

export interface CloudAutoSaveSnapshot {
  phase: CloudAutoSavePhase;
  lastSyncedAt: number | null;
  sourceLabelAr?: string;
  sourceLabelEn?: string;
  errorDetail?: string;
}

const CLOUD_AUTOSAVE_EVENT = 'smartteacher:cloud-autosave-status';

let currentSnapshot: CloudAutoSaveSnapshot = {
  phase: 'synced',
  lastSyncedAt: null,
};

export function getCloudAutoSaveSnapshot(): CloudAutoSaveSnapshot {
  return currentSnapshot;
}

export function reportCloudAutoSaveState(patch: Partial<CloudAutoSaveSnapshot>): void {
  currentSnapshot = {
    ...currentSnapshot,
    ...patch,
  };
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent<CloudAutoSaveSnapshot>(CLOUD_AUTOSAVE_EVENT, {
        detail: currentSnapshot,
      })
    );
  }
}

export function subscribeCloudAutoSaveState(
  listener: (snapshot: CloudAutoSaveSnapshot) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (event: Event) => {
    const custom = event as CustomEvent<CloudAutoSaveSnapshot>;
    listener(custom.detail || currentSnapshot);
  };
  window.addEventListener(CLOUD_AUTOSAVE_EVENT, handler);
  return () => window.removeEventListener(CLOUD_AUTOSAVE_EVENT, handler);
}
