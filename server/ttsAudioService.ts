import { expandPropheticAbbreviationForTts } from '../src/services/islamicSalutationGuard';
import type { ReelStyleTone, ReelVoiceName } from '../src/types/lesson';
import { getTtsAIClient, isQuotaError, isTransientApiError } from './geminiCore';

export function hasDominantArabic(text: string | undefined): boolean {
  const safe = typeof text === 'string' ? text : '';
  const arabicChars = (safe.match(/[\u0600-\u06FF]/g) || []).length;
  const latinChars = (safe.match(/[A-Za-z]/g) || []).length;
  return arabicChars >= 6 && arabicChars >= latinChars;
}

const ARABIC_BLOOM_SPEECH_MAP: Record<string, string> = {
  remember: 'التذكر',
  remembering: 'التذكر',
  understand: 'الفهم',
  understanding: 'الفهم',
  comprehension: 'الفهم',
  apply: 'التطبيق',
  applying: 'التطبيق',
  application: 'التطبيق',
  analyze: 'التحليل',
  analyzing: 'التحليل',
  analysis: 'التحليل',
  evaluate: 'التقويم',
  evaluating: 'التقويم',
  evaluation: 'التقويم',
  create: 'الإبداع',
  creating: 'الإبداع',
  synthesis: 'التركيب',
};

/**
 * Cleans Arabic narration text so stray English metadata, URLs, or Bloom keys never
 * confuse Gemini TTS into switching mid-sentence into English or foreign words.
 */
export function normalizeTextForArabicTts(text: string | undefined): string {
  return expandPropheticAbbreviationForTts(typeof text === 'string' ? text : '')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(
      /\b(remember|remembering|understand|understanding|comprehension|apply|applying|application|analyze|analyzing|analysis|evaluate|evaluating|evaluation|create|creating|synthesis)\b/gi,
      (m) => {
        return ARABIC_BLOOM_SPEECH_MAP[m.toLowerCase()] || '';
      }
    )
    .replace(/\b(PDF|PPTX|DOCX|MCQ|TTS|AI|QR)\b/gi, (m) => {
      const upper = m.toUpperCase();
      if (upper === 'PDF') return 'ملف بي دي إف';
      if (upper === 'PPTX') return 'عرض بوربوينت';
      if (upper === 'DOCX') return 'ملف وورد';
      if (upper === 'MCQ') return 'اختيار من متعدد';
      if (upper === 'QR') return 'رمز الاستجابة السريع';
      if (upper === 'AI') return 'الذكاء الاصطناعي';
      return '';
    })
    .replace(/[*_`#~|<>[\]{}]+/g, ' ')
    .replace(/\s*\(\s*\)\s*/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function generateReelSceneVoiceover(params: {
  text: string;
  voiceName: ReelVoiceName;
  tone: ReelStyleTone;
  language: 'ar' | 'en';
}): Promise<{ audioBase64: string; mimeType: string }> {
  const ttsAi = getTtsAIClient();
  const isArabic = hasDominantArabic(params.text) || params.language !== 'en';
  const preparedText = (isArabic ? normalizeTextForArabicTts(params.text) : params.text.trim()).slice(0, 3400);

  const styleByTone: Record<ReelStyleTone, string> = {
    storytelling: isArabic
      ? 'إلقاء عربي فصيح واضح ودافئ بأسلوب قصصي تربوي مع وقفات طبيعية بين الجمل.'
      : 'Warm, articulate educator telling an engaging educational story with clear pacing and natural pauses between paragraphs',
    inspiring: isArabic
      ? 'إلقاء عربي فصيح هادئ ووقور ومُلهم بصوت معلم تربوي مع وضوح مخارج الحروف.'
      : 'Inspiring, calm, and thoughtful educator with clear articulation and brief pauses between paragraphs',
    summary: isArabic
      ? 'إلقاء عربي فصيح واضح وواثق ومختصر بصوت معلم يلخص أهم نقاط الدرس.'
      : 'Clear, crisp, confident teacher summarizing key lesson points concisely with clear pauses between sections',
    question_hook: isArabic
      ? 'إلقاء عربي فصيح حيوي ومشجع يطرح الأسئلة التربوية بوضوح وتفاعل.'
      : 'Curious, enthusiastic, and encouraging teacher engaging students with natural pauses between sections',
  };

  const invokeTts = (model: 'gemini-3.8-flash-lite-tts' | 'gemini-3.8-flash-tts') =>
    ttsAi.models.generateContent({
      model,
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: preparedText,
              speechMetadata: {
                style: styleByTone[params.tone] || styleByTone.storytelling,
              },
            },
          ],
        },
      ],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          languageCode: isArabic ? 'ar-EG' : 'en-US',
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName: params.voiceName || 'Kore',
            },
          },
        },
      },
    });

  let response;
  try {
    response = await invokeTts('gemini-3.8-flash-lite-tts');
  } catch (err) {
    if (!isQuotaError(err) && isTransientApiError(err)) {
      await new Promise((r) => setTimeout(r, 900));
      try {
        response = await invokeTts('gemini-3.8-flash-tts');
      } catch {
        response = await invokeTts('gemini-3.8-flash-lite-tts');
      }
    } else {
      throw err;
    }
  }

  const inline = response.candidates?.[0]?.content?.parts?.[0]?.inlineData;
  if (!inline?.data) {
    throw new Error(
      isArabic ? 'لم يتم استلام ملف صوتي من خدمة النطق الصوتي.' : 'No audio data returned from TTS service.'
    );
  }

  return {
    audioBase64: inline.data,
    mimeType: inline.mimeType || 'audio/wav',
  };
}

/**
 * Splits long narration scripts at natural sentence/paragraph boundaries so
 * multi-part Gemini 3.8 TTS clips sound seamless when concatenated.
 */
export function splitNarrationIntoTtsChunks(text: string, maxCharsPerChunk = 2100, maxChunks = 3): string[] {
  const clean = text.replace(/\r\n/g, '\n').replace(/[ \t]+/g, ' ').trim();
  if (!clean) return [];
  if (clean.length <= maxCharsPerChunk) return [clean];

  const segments = clean
    .split(/(?<=[.!؟\n])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = '';

  for (const seg of segments) {
    if (chunks.length >= maxChunks) break;
    const candidate = current ? `${current} ${seg}` : seg;
    if (candidate.length <= maxCharsPerChunk) {
      current = candidate;
    } else {
      if (current) {
        chunks.push(current);
        current = seg.slice(0, maxCharsPerChunk);
      } else {
        chunks.push(seg.slice(0, maxCharsPerChunk));
        current = '';
      }
    }
  }
  if (current && chunks.length < maxChunks) {
    chunks.push(current);
  }
  return chunks.slice(0, maxChunks);
}

/**
 * Extracts raw PCM payload & header from a standard WAV buffer and concatenates
 * multiple Gemini 3.8 unary WAV buffers into one valid playable .wav file.
 */
export function extractWavDataSlice(wav: Buffer): { headerPrefix: Buffer; pcmData: Buffer } | null {
  if (wav.length < 44) return null;
  if (wav.toString('ascii', 0, 4) !== 'RIFF' || wav.toString('ascii', 8, 12) !== 'WAVE') {
    return null;
  }
  let offset = 12;
  while (offset + 8 <= wav.length) {
    const chunkId = wav.toString('ascii', offset, offset + 4);
    const chunkSize = wav.readUInt32LE(offset + 4);
    const dataStart = offset + 8;
    if (chunkId === 'data') {
      const safeEnd = Math.min(wav.length, dataStart + chunkSize);
      return {
        headerPrefix: Buffer.from(wav.subarray(0, dataStart)),
        pcmData: wav.subarray(dataStart, safeEnd),
      };
    }
    offset = dataStart + chunkSize + (chunkSize % 2);
  }
  return {
    headerPrefix: Buffer.from(wav.subarray(0, 44)),
    pcmData: wav.subarray(44),
  };
}

export function wrapRawPcmAsWav(pcmData: Buffer, sampleRate = 24000, channels = 1, bitsPerSample = 16): Buffer {
  const byteRate = sampleRate * channels * (bitsPerSample / 8);
  const blockAlign = channels * (bitsPerSample / 8);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + pcmData.length, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(pcmData.length, 40);
  return Buffer.concat([header, pcmData]);
}

export function ensureWavBuffer(raw: Buffer, mimeType?: string): Buffer {
  if (raw.length >= 44 && raw.toString('ascii', 0, 4) === 'RIFF' && raw.toString('ascii', 8, 12) === 'WAVE') {
    return raw;
  }
  const rateMatch = (mimeType || '').match(/rate=(\d+)/i);
  const sampleRate = rateMatch ? Number(rateMatch[1]) || 24000 : 24000;
  return wrapRawPcmAsWav(raw, sampleRate, 1, 16);
}

export function concatenateWavBuffers(buffers: Buffer[]): Buffer {
  if (buffers.length === 1) return buffers[0];
  const parsed = buffers
    .map((b) => extractWavDataSlice(b))
    .filter((x): x is { headerPrefix: Buffer; pcmData: Buffer } => Boolean(x && x.pcmData.length > 0));

  if (parsed.length === 0) return buffers[0];
  if (parsed.length === 1) return buffers[0];

  const header = Buffer.from(parsed[0].headerPrefix);
  const combinedPcm = Buffer.concat(parsed.map((p) => p.pcmData));
  const totalFileSizeMinus8 = header.length - 8 + combinedPcm.length;

  header.writeUInt32LE(totalFileSizeMinus8, 4);
  header.writeUInt32LE(combinedPcm.length, header.length - 4);
  return Buffer.concat([header, combinedPcm]);
}

/**
 * Converts a teacher's Official Lesson Prep Plan or Lesson Summary into a single
 * downloadable WAV audio briefing via Gemini 3.8 Flash Lite TTS (`v1beta`).
 */
export async function generateLessonAudioBriefing(params: {
  text: string;
  mode: 'prep_plan' | 'lesson_summary';
  voiceName: ReelVoiceName;
  language: 'ar' | 'en';
}): Promise<{ audioBase64: string; mimeType: string; chunkCount: number }> {
  const ttsAi = getTtsAIClient();
  const isArabic = hasDominantArabic(params.text) || params.language !== 'en';
  const preparedText = isArabic ? normalizeTextForArabicTts(params.text) : params.text.trim();
  const chunks = splitNarrationIntoTtsChunks(preparedText, isArabic ? 1050 : 1500, 6);

  if (chunks.length === 0) {
    throw new Error(isArabic ? 'لا يوجد نص كافٍ لتحويله إلى ملف صوتي.' : 'Not enough text to convert to audio.');
  }

  const stylePrompt =
    params.mode === 'prep_plan'
      ? isArabic
        ? 'قراءة عربية فصحى واضحة وهادئة ومتزنة بصوت معلم يشرح خطة الدرس مع وقفات قصيرة طبيعية بين المراحل.'
        : 'Calm, clear, well-paced educational coach briefing a teacher on their lesson preparation steps with comfortable pauses between stages'
      : isArabic
      ? 'قراءة عربية فصحى دافئة وواضحة وموجزة بصوت معلم يقدم ملخص الدرس.'
      : 'Warm, articulate, concise educator delivering an executive lesson summary suitable for listening while commuting';

  const synthesizeChunk = async (chunkText: string): Promise<Buffer> => {
    const invokeChunk = (model: 'gemini-3.8-flash-lite-tts' | 'gemini-3.8-flash-tts') =>
      ttsAi.models.generateContent({
        model,
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: chunkText,
                speechMetadata: {
                  style: stylePrompt,
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            languageCode: isArabic ? 'ar-EG' : 'en-US',
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: params.voiceName || 'Kore',
              },
            },
          },
        },
      });

    let response;
    try {
      response = await invokeChunk('gemini-3.8-flash-lite-tts');
    } catch (err) {
      if (!isQuotaError(err) && isTransientApiError(err)) {
        await new Promise((r) => setTimeout(r, 900));
        try {
          response = await invokeChunk('gemini-3.8-flash-tts');
        } catch {
          response = await invokeChunk('gemini-3.8-flash-lite-tts');
        }
      } else {
        throw err;
      }
    }

    const inline = response.candidates?.[0]?.content?.parts?.[0]?.inlineData;
    if (!inline?.data) {
      throw new Error(
        isArabic
          ? 'لم يتم استلام الصوت من خدمة النطق الصوتي. يرجى المحاولة مجددًا.'
          : 'No audio data returned from the TTS service.'
      );
    }
    return ensureWavBuffer(Buffer.from(inline.data, 'base64'), inline.mimeType);
  };

  const wavBuffers: Buffer[] = new Array(chunks.length);
  const concurrency = Math.min(3, chunks.length);
  let nextIdx = 0;

  const workers = Array.from({ length: concurrency }, async () => {
    while (true) {
      const myIdx = nextIdx;
      nextIdx += 1;
      if (myIdx >= chunks.length) break;
      wavBuffers[myIdx] = await synthesizeChunk(chunks[myIdx]);
    }
  });

  await Promise.all(workers);

  const finalWav = concatenateWavBuffers(wavBuffers);
  return {
    audioBase64: finalWav.toString('base64'),
    mimeType: 'audio/wav',
    chunkCount: wavBuffers.length,
  };
}
