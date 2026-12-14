import { useCallback, useEffect, useRef, useState } from 'react';

export type ConnectivityQuality = 'checking' | 'good' | 'fair' | 'weak' | 'offline';

interface NavigatorConnectionLike extends EventTarget {
  effectiveType?: string;
  downlink?: number;
  rtt?: number;
  saveData?: boolean;
}

export interface UploadConnectivityState {
  quality: ConnectivityQuality;
  latencyMs: number | null;
  avgLatencyMs: number | null;
  effectiveType: string | null;
  downlinkMbps: number | null;
  serverReachable: boolean;
  checking: boolean;
  preferChunked: boolean;
  temporaryDropDetected: boolean;
  temporaryDropsCount: number;
  recheck: () => Promise<void>;
}

function getNavigatorConnection(): NavigatorConnectionLike | null {
  if (typeof navigator === 'undefined') return null;
  const nav = navigator as Navigator & {
    connection?: NavigatorConnectionLike;
    mozConnection?: NavigatorConnectionLike;
    webkitConnection?: NavigatorConnectionLike;
  };
  return nav.connection || nav.mozConnection || nav.webkitConnection || null;
}

function classifyQuality(params: {
  online: boolean;
  serverReachable: boolean;
  latencyMs: number | null;
  effectiveType: string | null;
  downlinkMbps: number | null;
  rttMs: number | null;
  saveData: boolean;
}): ConnectivityQuality {
  if (!params.online || !params.serverReachable) return 'offline';

  const eff = (params.effectiveType || '').toLowerCase();
  if (
    eff === 'slow-2g' ||
    eff === '2g' ||
    params.saveData ||
    (params.downlinkMbps !== null && params.downlinkMbps > 0 && params.downlinkMbps < 1.0) ||
    (params.rttMs !== null && params.rttMs >= 800) ||
    (params.latencyMs !== null && params.latencyMs >= 1400)
  ) {
    return 'weak';
  }

  if (
    eff === '3g' ||
    (params.downlinkMbps !== null && params.downlinkMbps > 0 && params.downlinkMbps < 2.5) ||
    (params.rttMs !== null && params.rttMs >= 300) ||
    (params.latencyMs !== null && params.latencyMs >= 650)
  ) {
    return 'fair';
  }

  return 'good';
}

/**
 * Continuously monitors real browser network conditions + live /api/health server latency
 * and temporary disconnects so teachers get instant interactive alerts during uploads.
 */
export function useUploadConnectivity(
  isOnlineProp: boolean,
  isUploadActive = false
): UploadConnectivityState {
  const [quality, setQuality] = useState<ConnectivityQuality>(isOnlineProp ? 'checking' : 'offline');
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [avgLatencyMs, setAvgLatencyMs] = useState<number | null>(null);
  const [effectiveType, setEffectiveType] = useState<string | null>(null);
  const [downlinkMbps, setDownlinkMbps] = useState<number | null>(null);
  const [serverReachable, setServerReachable] = useState<boolean>(isOnlineProp);
  const [checking, setChecking] = useState<boolean>(false);
  const [temporaryDropDetected, setTemporaryDropDetected] = useState<boolean>(false);
  const [temporaryDropsCount, setTemporaryDropsCount] = useState<number>(0);

  const probeInFlightRef = useRef(false);
  const mountedRef = useRef(true);
  const samplesRef = useRef<number[]>([]);
  const wasReachableRef = useRef<boolean>(isOnlineProp);
  const stableRecoveryStreakRef = useRef<number>(0);

  const runProbe = useCallback(async () => {
    if (probeInFlightRef.current) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;

    const browserOnline =
      isOnlineProp && (typeof navigator === 'undefined' || navigator.onLine !== false);
    const conn = getNavigatorConnection();
    const eff = typeof conn?.effectiveType === 'string' ? conn.effectiveType : null;
    const dl = typeof conn?.downlink === 'number' && Number.isFinite(conn.downlink) ? conn.downlink : null;
    const rtt = typeof conn?.rtt === 'number' && Number.isFinite(conn.rtt) ? conn.rtt : null;
    const saveData = Boolean(conn?.saveData);

    if (mountedRef.current) {
      setEffectiveType(eff);
      setDownlinkMbps(dl);
    }

    if (!browserOnline) {
      if (mountedRef.current) {
        stableRecoveryStreakRef.current = 0;
        if (wasReachableRef.current) {
          setTemporaryDropDetected(true);
          setTemporaryDropsCount((c) => c + 1);
        }
        wasReachableRef.current = false;
        setServerReachable(false);
        setLatencyMs(null);
        setQuality('offline');
        setChecking(false);
      }
      return;
    }

    probeInFlightRef.current = true;
    if (mountedRef.current) setChecking(true);

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5500);
    const startedAt = performance.now();

    try {
      const res = await fetch(`/api/health?t=${Date.now()}`, {
        method: 'GET',
        cache: 'no-store',
        credentials: 'include',
        signal: controller.signal,
      });
      const elapsed = Math.max(1, Math.round(performance.now() - startedAt));
      const reachable = res.ok;

      if (mountedRef.current) {
        const nextQuality = classifyQuality({
          online: true,
          serverReachable: reachable,
          latencyMs: reachable ? elapsed : null,
          effectiveType: eff,
          downlinkMbps: dl,
          rttMs: rtt,
          saveData,
        });

        if (!reachable) {
          stableRecoveryStreakRef.current = 0;
          if (wasReachableRef.current) {
            setTemporaryDropDetected(true);
            setTemporaryDropsCount((c) => c + 1);
          }
        } else if (!wasReachableRef.current) {
          // Connection recovered after a temporary drop
          stableRecoveryStreakRef.current = 1;
          setTemporaryDropDetected(true);
        } else if (nextQuality === 'good' || nextQuality === 'fair') {
          stableRecoveryStreakRef.current += 1;
          if (stableRecoveryStreakRef.current >= 3) {
            setTemporaryDropDetected(false);
          }
        } else {
          stableRecoveryStreakRef.current = 0;
        }

        wasReachableRef.current = reachable;
        setServerReachable(reachable);
        setLatencyMs(reachable ? elapsed : null);

        if (reachable) {
          const nextSamples = [...samplesRef.current, elapsed].slice(-5);
          samplesRef.current = nextSamples;
          const avg = Math.round(nextSamples.reduce((a, b) => a + b, 0) / nextSamples.length);
          setAvgLatencyMs(avg);
        }

        setQuality(nextQuality);
      }
    } catch {
      if (mountedRef.current) {
        stableRecoveryStreakRef.current = 0;
        if (wasReachableRef.current) {
          setTemporaryDropDetected(true);
          setTemporaryDropsCount((c) => c + 1);
        }
        wasReachableRef.current = false;
        setServerReachable(false);
        setLatencyMs(null);
        setQuality('offline');
      }
    } finally {
      window.clearTimeout(timer);
      probeInFlightRef.current = false;
      if (mountedRef.current) setChecking(false);
    }
  }, [isOnlineProp]);

  useEffect(() => {
    mountedRef.current = true;
    void runProbe();

    const onOnline = () => void runProbe();
    const onOffline = () => {
      stableRecoveryStreakRef.current = 0;
      if (wasReachableRef.current) {
        setTemporaryDropDetected(true);
        setTemporaryDropsCount((c) => c + 1);
      }
      wasReachableRef.current = false;
      setServerReachable(false);
      setLatencyMs(null);
      setQuality('offline');
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void runProbe();
      }
    };
    const conn = getNavigatorConnection();
    const onConnChange = () => void runProbe();

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisibility);
    conn?.addEventListener?.('change', onConnChange);

    // Periodic lightweight latency probe: every 8s during active uploads, 20s while idle
    const intervalMs = isUploadActive ? 8_000 : 20_000;
    const pollTimer = window.setInterval(() => {
      void runProbe();
    }, intervalMs);

    return () => {
      mountedRef.current = false;
      window.clearInterval(pollTimer);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisibility);
      conn?.removeEventListener?.('change', onConnChange);
    };
  }, [runProbe, isUploadActive]);

  return {
    quality,
    latencyMs,
    avgLatencyMs,
    effectiveType,
    downlinkMbps,
    serverReachable,
    checking,
    preferChunked: quality === 'weak' || quality === 'fair' || temporaryDropDetected,
    temporaryDropDetected,
    temporaryDropsCount,
    recheck: runProbe,
  };
}
