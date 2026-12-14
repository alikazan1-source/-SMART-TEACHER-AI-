import { useCallback, useEffect, useRef, useState } from 'react';

export interface UndoableHistoryOptions<T> {
  /** Unique identifier (e.g., project.id) — resets stacks when switched. */
  scopeKey: string;
  /** Maximum undo steps kept in memory. Default: 30. */
  maxDepth?: number;
  /** Coalesce rapid consecutive edits within this window (ms) into one undo step. Default: 900ms. */
  coalesceMs?: number;
  /** Whether keyboard shortcuts (Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, Ctrl+Y) are enabled. Default: true. */
  enableShortcuts?: boolean;
  /** Disabled when project is archived/read-only. */
  disabled?: boolean;
  /** Optional localStorage recovery key prefix for crash recovery. */
  recoveryStoragePrefix?: string;
  /** Called when keyboard shortcut or button triggers undo/redo with the restored snapshot. */
  onApplySnapshot?: (restored: T, direction: 'undo' | 'redo') => void;
}

export interface LocalRecoveryPayload<T> {
  savedAt: number;
  data: T;
}

const DEFAULT_MAX_DEPTH = 30;
const DEFAULT_COALESCE_MS = 900;

function readRecoveryFromStorage<T>(storageKey: string): LocalRecoveryPayload<T> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LocalRecoveryPayload<T>;
    if (!parsed || typeof parsed.savedAt !== 'number' || !parsed.data) return null;
    // Ignore stale recovery drafts older than 48 hours
    if (Date.now() - parsed.savedAt > 48 * 60 * 60 * 1000) {
      window.localStorage.removeItem(storageKey);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function useUndoableDraft<T>(
  currentValue: T,
  options: UndoableHistoryOptions<T>
) {
  const {
    scopeKey,
    maxDepth = DEFAULT_MAX_DEPTH,
    coalesceMs = DEFAULT_COALESCE_MS,
    enableShortcuts = true,
    disabled = false,
    recoveryStoragePrefix,
    onApplySnapshot,
  } = options;

  const [past, setPast] = useState<T[]>([]);
  const [future, setFuture] = useState<T[]>([]);
  const [recoveryDraft, setRecoveryDraft] = useState<LocalRecoveryPayload<T> | null>(null);

  const currentRef = useRef<T>(currentValue);
  currentRef.current = currentValue;

  const lastPushTimeRef = useRef<number>(0);
  const onApplyRef = useRef(onApplySnapshot);
  onApplyRef.current = onApplySnapshot;

  const recoveryKey = recoveryStoragePrefix ? `${recoveryStoragePrefix}_${scopeKey}` : '';

  // Reset history stacks and check for crash-recovery drafts whenever scopeKey changes
  useEffect(() => {
    setPast([]);
    setFuture([]);
    lastPushTimeRef.current = 0;
    if (recoveryKey) {
      setRecoveryDraft(readRecoveryFromStorage<T>(recoveryKey));
    } else {
      setRecoveryDraft(null);
    }
  }, [scopeKey, recoveryKey]);

  /**
   * Call BEFORE applying a user mutation so the pre-mutation state is saved on the undo stack.
   * Rapid edits within `coalesceMs` coalesce onto the existing top snapshot so typing a sentence
   * becomes a single clean undo step.
   */
  const recordBeforeChange = useCallback(
    (previousSnapshot: T, forceNewStep = false) => {
      if (disabled) return;
      const now = Date.now();
      const shouldCoalesce = !forceNewStep && now - lastPushTimeRef.current < coalesceMs;
      lastPushTimeRef.current = now;

      setPast((prev) => {
        if (shouldCoalesce && prev.length > 0) {
          return prev;
        }
        const next = [...prev, previousSnapshot];
        return next.length > maxDepth ? next.slice(next.length - maxDepth) : next;
      });
      setFuture([]);
    },
    [disabled, coalesceMs, maxDepth]
  );

  const undo = useCallback((): T | null => {
    if (disabled) return null;
    let restored: T | null = null;
    setPast((prev) => {
      if (prev.length === 0) return prev;
      restored = prev[prev.length - 1];
      return prev.slice(0, -1);
    });
    if (restored !== null) {
      const snapshotToRestore = restored as T;
      const beforeUndo = currentRef.current;
      setFuture((prev) => {
        const next = [beforeUndo, ...prev];
        return next.length > maxDepth ? next.slice(0, maxDepth) : next;
      });
      lastPushTimeRef.current = 0;
      onApplyRef.current?.(snapshotToRestore, 'undo');
      return snapshotToRestore;
    }
    return null;
  }, [disabled, maxDepth]);

  const redo = useCallback((): T | null => {
    if (disabled) return null;
    let restored: T | null = null;
    setFuture((prev) => {
      if (prev.length === 0) return prev;
      restored = prev[0];
      return prev.slice(1);
    });
    if (restored !== null) {
      const snapshotToRestore = restored as T;
      const beforeRedo = currentRef.current;
      setPast((prev) => {
        const next = [...prev, beforeRedo];
        return next.length > maxDepth ? next.slice(next.length - maxDepth) : next;
      });
      lastPushTimeRef.current = 0;
      onApplyRef.current?.(snapshotToRestore, 'redo');
      return snapshotToRestore;
    }
    return null;
  }, [disabled, maxDepth]);

  const clearHistory = useCallback(() => {
    setPast([]);
    setFuture([]);
    lastPushTimeRef.current = 0;
  }, []);

  const persistLocalRecovery = useCallback(
    (snapshot: T) => {
      if (!recoveryKey || typeof window === 'undefined') return;
      try {
        const payload: LocalRecoveryPayload<T> = {
          savedAt: Date.now(),
          data: snapshot,
        };
        const serialized = JSON.stringify(payload);
        // Protect localStorage quota: skip recovery cache if payload exceeds 1.5 MB
        if (serialized.length > 1_500_000) return;
        window.localStorage.setItem(recoveryKey, serialized);
      } catch {
        // Ignore QuotaExceededError gracefully
      }
    },
    [recoveryKey]
  );

  const clearLocalRecovery = useCallback(() => {
    if (!recoveryKey || typeof window === 'undefined') return;
    try {
      window.localStorage.removeItem(recoveryKey);
    } catch {
      // Ignore storage errors
    }
    setRecoveryDraft(null);
  }, [recoveryKey]);

  const dismissRecoveryDraft = useCallback(() => {
    clearLocalRecovery();
  }, [clearLocalRecovery]);

  // Global keyboard shortcuts (Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, Ctrl+Y)
  useEffect(() => {
    if (!enableShortcuts || disabled || typeof window === 'undefined') return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const hasModifier = e.metaKey || e.ctrlKey;
      if (!hasModifier || e.altKey) return;

      // Do not hijack native text undo while actively editing inside inputs/textareas
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || target?.isContentEditable) {
        return;
      }

      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) {
        if (past.length > 0) {
          e.preventDefault();
          undo();
        }
      } else if ((key === 'z' && e.shiftKey) || (key === 'y' && !e.shiftKey)) {
        if (future.length > 0) {
          e.preventDefault();
          redo();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enableShortcuts, disabled, past.length, future.length, undo, redo]);

  return {
    canUndo: !disabled && past.length > 0,
    canRedo: !disabled && future.length > 0,
    undoCount: past.length,
    redoCount: future.length,
    recordBeforeChange,
    undo,
    redo,
    clearHistory,
    recoveryDraft,
    persistLocalRecovery,
    clearLocalRecovery,
    dismissRecoveryDraft,
  };
}
