import type { ReelAmbientBedId } from '../types/lesson';

/**
 * Pure Web Audio API harmonic ambient bed synthesizer with smooth Auto-Ducking.
 * Zero external copyrighted audio files; works 100% offline in both live preview and exported video.
 */

export interface AmbientBedPresetMeta {
  id: ReelAmbientBedId;
  labelAr: string;
  labelEn: string;
  descAr: string;
}

export const REEL_AMBIENT_BEDS: readonly AmbientBedPresetMeta[] = [
  {
    id: 'none',
    labelAr: 'بدون خلفية صوتية',
    labelEn: 'No Ambient Bed',
    descAr: 'التعليق الصوتي فقط دون موسيقى خلفية',
  },
  {
    id: 'calm_pad',
    labelAr: 'خلفية هادئة متأمّلة',
    labelEn: 'Calm Reflective Pad',
    descAr: 'نغمة دافئة هادئة تنخفض تلقائياً أثناء الكلام',
  },
  {
    id: 'warm_chime',
    labelAr: 'أجراس تربوية لطيفة',
    labelEn: 'Warm Academic Chime',
    descAr: 'نبضات هارمونية ناعمة مناسبة للقصص والعِبر',
  },
  {
    id: 'focus_pulse',
    labelAr: 'إيقاع تركيز تعليمي',
    labelEn: 'Focus Pulse',
    descAr: 'خلفية إيقاعية خفيفة تناسب التحديات والبطاقات السريعة',
  },
] as const;

export interface DuckingWindow {
  startSec: number;
  endSec: number;
}

/**
 * Schedules a gentle synthesized ambient bed across `totalDurationSec` on the given AudioContext,
 * connected to `destination`, with automatic smooth volume ducking during voiceover windows.
 */
export function scheduleAmbientBedWithAutoDucking(params: {
  audioCtx: AudioContext;
  destination: AudioNode;
  preset: ReelAmbientBedId;
  startTimeSec: number;
  totalDurationSec: number;
  duckWindows: DuckingWindow[];
}): { stop: () => void } {
  const { audioCtx, destination, preset, startTimeSec, totalDurationSec, duckWindows } = params;
  if (preset === 'none' || totalDurationSec <= 0.2) {
    return { stop: () => {} };
  }

  const masterGain = audioCtx.createGain();
  const filter = audioCtx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(preset === 'warm_chime' ? 1400 : 880, startTimeSec);
  filter.Q.setValueAtTime(0.7, startTimeSec);

  const fullLevel = preset === 'calm_pad' ? 0.14 : preset === 'warm_chime' ? 0.12 : 0.11;
  const duckedLevel = fullLevel * 0.26; // Smooth -12dB ducking under voiceover

  masterGain.gain.setValueAtTime(0.0001, startTimeSec);
  masterGain.gain.linearRampToValueAtTime(fullLevel, startTimeSec + 0.6);

  // Schedule smooth duck-down and swell-up envelopes around each speech window
  for (const w of duckWindows) {
    const s = Math.max(startTimeSec + 0.05, startTimeSec + w.startSec - 0.12);
    const e = Math.min(startTimeSec + totalDurationSec - 0.1, startTimeSec + w.endSec + 0.15);
    if (e <= s) continue;
    masterGain.gain.setValueAtTime(fullLevel, s);
    masterGain.gain.linearRampToValueAtTime(duckedLevel, s + 0.22);
    masterGain.gain.setValueAtTime(duckedLevel, Math.max(s + 0.22, e - 0.18));
    masterGain.gain.linearRampToValueAtTime(fullLevel, e + 0.28);
  }

  // Gentle fade-out at end of reel
  const endTime = startTimeSec + totalDurationSec;
  masterGain.gain.setValueAtTime(fullLevel, Math.max(startTimeSec + 0.6, endTime - 0.8));
  masterGain.gain.linearRampToValueAtTime(0.0001, endTime);

  filter.connect(masterGain);
  masterGain.connect(destination);

  const chordFreqs =
    preset === 'calm_pad'
      ? [174.61, 220.0, 261.63, 329.63] // Fmaj7 warm meditative pad
      : preset === 'warm_chime'
      ? [196.0, 246.94, 293.66, 392.0] // G major open peaceful chord
      : [146.83, 220.0, 293.66, 349.23]; // D minor focus bed

  const activeNodes: OscillatorNode[] = [];

  chordFreqs.forEach((freq, idx) => {
    const osc = audioCtx.createOscillator();
    osc.type = idx === 0 ? 'sine' : idx % 2 === 0 ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(freq, startTimeSec);

    // Subtle harmonic drift for organic warmth
    const oscGain = audioCtx.createGain();
    oscGain.gain.setValueAtTime(idx === 0 ? 0.34 : 0.22, startTimeSec);

    if (preset === 'focus_pulse') {
      const lfo = audioCtx.createOscillator();
      const lfoGain = audioCtx.createGain();
      lfo.frequency.setValueAtTime(1.5, startTimeSec);
      lfoGain.gain.setValueAtTime(0.06, startTimeSec);
      lfo.connect(lfoGain);
      lfoGain.connect(oscGain.gain);
      lfo.start(startTimeSec);
      lfo.stop(endTime + 0.05);
      activeNodes.push(lfo);
    }

    osc.connect(oscGain);
    oscGain.connect(filter);
    osc.start(startTimeSec);
    osc.stop(endTime + 0.05);
    activeNodes.push(osc);
  });

  // Gentle periodic harmonic chime accents for warm_chime preset
  if (preset === 'warm_chime') {
    const chimeNotes = [523.25, 587.33, 659.25, 783.99];
    const step = 3.2;
    for (let t = 0.4, n = 0; t < totalDurationSec - 0.8; t += step, n += 1) {
      const chimeOsc = audioCtx.createOscillator();
      const chimeGain = audioCtx.createGain();
      chimeOsc.type = 'sine';
      chimeOsc.frequency.setValueAtTime(chimeNotes[n % chimeNotes.length], startTimeSec + t);
      chimeGain.gain.setValueAtTime(0.0001, startTimeSec + t);
      chimeGain.gain.linearRampToValueAtTime(0.16, startTimeSec + t + 0.04);
      chimeGain.gain.exponentialRampToValueAtTime(0.0001, startTimeSec + t + 1.4);
      chimeOsc.connect(chimeGain);
      chimeGain.connect(filter);
      chimeOsc.start(startTimeSec + t);
      chimeOsc.stop(startTimeSec + t + 1.5);
      activeNodes.push(chimeOsc);
    }
  }

  return {
    stop: () => {
      activeNodes.forEach((node) => {
        try {
          node.stop();
        } catch {
          // already stopped
        }
      });
      try {
        masterGain.disconnect();
        filter.disconnect();
      } catch {
        // ignore
      }
    },
  };
}
