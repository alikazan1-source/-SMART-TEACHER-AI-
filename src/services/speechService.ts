import type { AppLanguage } from '../types/lesson';

export function isSpeechSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined'
  );
}

let cachedVoices: SpeechSynthesisVoice[] = [];
let voicesListenerBound = false;
const voiceSubscribers = new Set<() => void>();

let activeQueueCancelled = false;
let activeUtterance: SpeechSynthesisUtterance | null = null;
let keepAliveTimer: number | null = null;
let startWatchdogTimer: number | null = null;
let scheduledSpeakTimer: number | null = null;

function refreshVoicesCache(): SpeechSynthesisVoice[] {
  if (!isSpeechSupported()) return [];
  try {
    const list = window.speechSynthesis.getVoices() || [];
    if (list.length > 0) {
      cachedVoices = list;
    }
    return cachedVoices.length > 0 ? cachedVoices : list;
  } catch {
    return cachedVoices;
  }
}

function bindVoicesListener(): void {
  if (voicesListenerBound || !isSpeechSupported()) return;
  voicesListenerBound = true;
  refreshVoicesCache();
  try {
    const notify = () => {
      refreshVoicesCache();
      voiceSubscribers.forEach((cb) => {
        try {
          cb();
        } catch {
          // Ignore subscriber errors
        }
      });
    };
    if (typeof window.speechSynthesis.addEventListener === 'function') {
      window.speechSynthesis.addEventListener('voiceschanged', notify);
    } else {
      window.speechSynthesis.onvoiceschanged = notify;
    }
  } catch {
    // Ignore unsupported event listener implementations
  }
}

bindVoicesListener();

export function subscribeVoicesChanged(callback: () => void): () => void {
  bindVoicesListener();
  voiceSubscribers.add(callback);
  return () => {
    voiceSubscribers.delete(callback);
  };
}

function clearTimers(): void {
  if (keepAliveTimer !== null) {
    window.clearInterval(keepAliveTimer);
    keepAliveTimer = null;
  }
  if (startWatchdogTimer !== null) {
    window.clearTimeout(startWatchdogTimer);
    startWatchdogTimer = null;
  }
  if (scheduledSpeakTimer !== null) {
    window.clearTimeout(scheduledSpeakTimer);
    scheduledSpeakTimer = null;
  }
}

export function stopSpeech(): void {
  activeQueueCancelled = true;
  activeUtterance = null;
  clearTimers();
  if (!isSpeechSupported()) return;
  try {
    if (window.speechSynthesis.speaking || window.speechSynthesis.pending || window.speechSynthesis.paused) {
      window.speechSynthesis.cancel();
    }
  } catch {
    // Ignore browser speech errors
  }
}

export function pauseSpeech(): void {
  if (!isSpeechSupported()) return;
  try {
    if (window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
      window.speechSynthesis.pause();
    }
  } catch {
    // Ignore pause errors on browsers that don't support pause
  }
}

export function resumeSpeech(): void {
  if (!isSpeechSupported()) return;
  try {
    if (window.speechSynthesis.paused) {
      window.speechSynthesis.resume();
    }
  } catch {
    // Ignore resume errors
  }
}

export function isSpeechPaused(): boolean {
  if (!isSpeechSupported()) return false;
  try {
    return Boolean(window.speechSynthesis.paused);
  } catch {
    return false;
  }
}

export function getArabicDeviceVoices(): SpeechSynthesisVoice[] {
  const voices = refreshVoicesCache();
  return voices.filter(
    (v) => v.lang.toLowerCase().startsWith('ar') || /arabic|عرب/i.test(v.name)
  );
}

export function findVoiceForLang(lang: AppLanguage): SpeechSynthesisVoice | undefined {
  if (!isSpeechSupported()) return undefined;
  const voices = refreshVoicesCache();
  if (lang === 'ar') {
    const arabicVoices = getArabicDeviceVoices();
    return (
      arabicVoices.find((v) => /^ar-(sa|eg|ae|lb|jo|kw|qa)/i.test(v.lang) && v.localService) ||
      arabicVoices.find((v) => /^ar-(sa|eg|ae|lb|jo|kw|qa)/i.test(v.lang)) ||
      arabicVoices[0]
    );
  }
  return (
    voices.find((v) => /^en-(us|gb)/i.test(v.lang) && v.localService) ||
    voices.find((v) => v.lang.toLowerCase().startsWith('en'))
  );
}

export function hasArabicDeviceVoice(): boolean {
  return getArabicDeviceVoices().length > 0;
}

function splitSpeechChunks(text: string, maxLen = 190): string[] {
  const sentences = text
    .split(/(?<=[.!؟،\n])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const chunks: string[] = [];
  let buf = '';
  for (const s of sentences) {
    if ((buf + ' ' + s).trim().length <= maxLen) {
      buf = (buf + ' ' + s).trim();
    } else {
      if (buf) chunks.push(buf);
      if (s.length > maxLen) {
        // Split on spaces when possible so Arabic words are never sliced mid-word
        const words = s.split(/\s+/);
        let wordBuf = '';
        for (const w of words) {
          if ((wordBuf + ' ' + w).trim().length <= maxLen) {
            wordBuf = (wordBuf + ' ' + w).trim();
          } else {
            if (wordBuf) chunks.push(wordBuf);
            wordBuf = w.length > maxLen ? w.slice(0, maxLen) : w;
          }
        }
        buf = wordBuf;
      } else {
        buf = s;
      }
    }
  }
  if (buf) chunks.push(buf);
  return chunks;
}

export interface SpeakTextOptions {
  slowForYoung?: boolean;
  rate?: number;
  onStart?: () => void;
  onProgress?: (chunkIndex: number, totalChunks: number) => void;
  onEnd?: () => void;
  onError?: (reason: string) => void;
  onMissingVoice?: () => void;
  onStalled?: () => void;
}

export function speakText(
  text: string,
  lang: AppLanguage = 'ar',
  options?: SpeakTextOptions
): boolean {
  if (!isSpeechSupported()) {
    options?.onError?.('unsupported');
    return false;
  }

  bindVoicesListener();

  const cleaned = (text || '').replace(/[*#_`~]/g, '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return false;

  const detectedArabic = /[\u0600-\u06FF]{3,}/.test(cleaned);
  const effectiveLang: AppLanguage = detectedArabic ? 'ar' : lang;

  try {
    const synth = window.speechSynthesis;
    const wasBusy = synth.speaking || synth.pending || synth.paused;
    clearTimers();
    activeQueueCancelled = false;
    activeUtterance = null;

    if (wasBusy) {
      synth.cancel();
    }
    if (synth.paused) {
      synth.resume();
    }

    const matchedVoice = findVoiceForLang(effectiveLang);
    if (effectiveLang === 'ar' && !matchedVoice) {
      options?.onMissingVoice?.();
    }

    const chunks = splitSpeechChunks(cleaned, options?.slowForYoung ? 140 : 190);
    if (chunks.length === 0) return false;

    const rate =
      typeof options?.rate === 'number' && Number.isFinite(options.rate)
        ? Math.min(2, Math.max(0.5, options.rate))
        : options?.slowForYoung
        ? 0.68
        : 0.98;

    let idx = 0;
    let hasStartedAnyChunk = false;

    // Chrome desktop/Android silently pauses utterances longer than ~15s unless nudged
    keepAliveTimer = window.setInterval(() => {
      try {
        if (!activeQueueCancelled && synth.speaking && !synth.paused) {
          synth.resume();
        }
      } catch {
        // Ignore keepalive errors
      }
    }, 10_000);

    const speakNext = () => {
      if (activeQueueCancelled || idx >= chunks.length) {
        clearTimers();
        activeUtterance = null;
        options?.onEnd?.();
        return;
      }

      const utterance = new SpeechSynthesisUtterance(chunks[idx]);
      // Retain strong reference to prevent Chromium garbage-collecting mid-sentence
      activeUtterance = utterance;
      utterance.lang = effectiveLang === 'en' ? 'en-US' : matchedVoice?.lang || 'ar-SA';
      utterance.rate = rate;
      utterance.pitch = 1.0;
      utterance.volume = 1.0;
      if (matchedVoice) {
        utterance.voice = matchedVoice;
      }

      const currentIdx = idx;
      utterance.onstart = () => {
        if (startWatchdogTimer !== null) {
          window.clearTimeout(startWatchdogTimer);
          startWatchdogTimer = null;
        }
        if (!hasStartedAnyChunk) {
          hasStartedAnyChunk = true;
          options?.onStart?.();
        }
        options?.onProgress?.(currentIdx + 1, chunks.length);
      };

      utterance.onend = () => {
        if (startWatchdogTimer !== null) {
          window.clearTimeout(startWatchdogTimer);
          startWatchdogTimer = null;
        }
        if (activeQueueCancelled) return;
        idx += 1;
        speakNext();
      };

      utterance.onerror = (ev) => {
        if (startWatchdogTimer !== null) {
          window.clearTimeout(startWatchdogTimer);
          startWatchdogTimer = null;
        }
        const errCode = (ev as SpeechSynthesisErrorEvent)?.error || 'speech_error';
        if (activeQueueCancelled || errCode === 'canceled' || errCode === 'interrupted') {
          return;
        }
        activeQueueCancelled = true;
        clearTimers();
        activeUtterance = null;
        options?.onError?.(errCode);
        options?.onEnd?.();
      };

      // Watchdog on first chunk: some browsers/iframes silently swallow speak() without firing onstart/onerror
      if (currentIdx === 0) {
        startWatchdogTimer = window.setTimeout(() => {
          if (!hasStartedAnyChunk && !activeQueueCancelled && !synth.speaking) {
            activeQueueCancelled = true;
            clearTimers();
            activeUtterance = null;
            try {
              synth.cancel();
            } catch {
              // Ignore
            }
            options?.onStalled?.();
            options?.onEnd?.();
          }
        }, 2800);
      }

      synth.speak(utterance);
    };

    // Invoke synchronously when idle to preserve iOS/Android user-gesture activation;
    // wait 60ms only after an active cancel() to avoid Chromium dropping the next utterance.
    if (wasBusy) {
      scheduledSpeakTimer = window.setTimeout(() => {
        scheduledSpeakTimer = null;
        speakNext();
      }, 60);
    } else {
      speakNext();
    }

    return true;
  } catch {
    clearTimers();
    options?.onError?.('exception');
    return false;
  }
}
