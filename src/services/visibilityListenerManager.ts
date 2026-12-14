/**
 * Visibility-aware Firestore real-time listener manager.
 *
 * Automatically pauses idle `onSnapshot` listeners after a grace period when the
 * browser tab is hidden (`document.visibilityState === 'hidden'`), and seamlessly
 * re-attaches them as soon as the teacher returns to the tab. This prevents background
 * tabs from burning daily Firestore real-time update units and mobile battery.
 */

const DEFAULT_IDLE_GRACE_MS = 45_000;

export function createVisibilityManagedSubscription(
  attach: () => () => void,
  options?: { idleGraceMs?: number }
): () => void {
  const idleGraceMs = Math.max(5_000, options?.idleGraceMs ?? DEFAULT_IDLE_GRACE_MS);

  let disposed = false;
  let activeUnsub: (() => void) | null = null;
  let pauseTimer: number | null = null;

  const clearPauseTimer = () => {
    if (pauseTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(pauseTimer);
      pauseTimer = null;
    }
  };

  const detachActive = () => {
    if (activeUnsub) {
      const fn = activeUnsub;
      activeUnsub = null;
      try {
        fn();
      } catch {
        // Ignore teardown errors
      }
    }
  };

  const ensureAttached = () => {
    if (disposed || activeUnsub) return;
    activeUnsub = attach();
  };

  const handleVisibilityChange = () => {
    if (disposed || typeof document === 'undefined') return;
    if (document.visibilityState === 'hidden') {
      clearPauseTimer();
      pauseTimer = window.setTimeout(() => {
        pauseTimer = null;
        if (!disposed && document.visibilityState === 'hidden') {
          detachActive();
        }
      }, idleGraceMs);
    } else {
      clearPauseTimer();
      ensureAttached();
    }
  };

  // Start attached immediately if document is visible (or non-DOM environment)
  if (typeof document === 'undefined' || document.visibilityState !== 'hidden') {
    ensureAttached();
  } else {
    handleVisibilityChange();
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibilityChange);
  }

  return () => {
    disposed = true;
    clearPauseTimer();
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    }
    detachActive();
  };
}
