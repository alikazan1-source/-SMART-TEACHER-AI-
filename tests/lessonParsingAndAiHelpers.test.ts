import JSZip from 'jszip';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  detectSafeMimeFromBuffer,
  extractDocxPlainText,
  isPlainTextBuffer,
  normalizeUploadedFilename,
  prepareValidatedUploadFile,
} from '../server/lessonUploadParser';
import {
  concatenateWavBuffers,
  ensureWavBuffer,
  extractWavDataSlice,
  hasDominantArabic,
  isDailyQuotaError,
  isGeminiModelInCooldown,
  isQuotaError,
  isServiceUnavailableError,
  isTransientApiError,
  normalizeGeneratedCompetitionQuestion,
  normalizeOfficialPrepMinutes,
  normalizeTextForArabicTts,
  normalizeTimelineMinutes,
  parseJsonSafe,
  parseQuotaRetryMs,
  recordGeminiModelFailure,
  repairMalformedJson,
  resetGeminiModelCooldownsForTest,
  splitNarrationIntoTtsChunks,
  wrapRawPcmAsWav,
} from '../server/geminiService';
import {
  generateDifferentiatedTracks,
  generateParentSummaryCard,
  generateVoiceLessonBlueprint,
  gradeStudentWorksheet,
  safeParseJson as safeParseSuiteJson,
} from '../server/aiSuiteServices';
import {
  buildModuleCopyText,
  getModuleExportActions,
  getModuleShareUrl,
} from '../src/services/moduleContentExtractor';
import {
  generateWithBackupProviders,
  getActiveAiPlatformSnapshot,
  getPreferredEcoFreeProvider,
  isEcoFreeModeEnabled,
  parseAiAgentPreference,
  resetBackupProviderCooldownsForTest,
  setBackupProviderCooldown,
} from '../server/aiFailoverProvider';
import type { LessonPlan, LessonProject } from '../src/types/lesson';

describe('Lesson Upload Parser: Magic-Byte Sniffing, DOCX Extraction & Filename Sanitization', () => {
  it('detects canonical MIME types strictly from file magic bytes regardless of misleading mobile extensions', () => {
    // CamScanner PDF with leading BOM + whitespace before %PDF-1.7
    const scannedPdf = Buffer.concat([
      Buffer.from([0xef, 0xbb, 0xbf, 0x20, 0x0a]),
      Buffer.from('%PDF-1.7\n1 0 obj\n', 'ascii'),
    ]);
    expect(detectSafeMimeFromBuffer(scannedPdf, 'application/octet-stream', '')).toBe('application/pdf');

    // PNG header
    const pngBuf = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    expect(detectSafeMimeFromBuffer(pngBuf, 'image/jpeg', '.jpg')).toBe('image/png');

    // JPEG header
    const jpgBuf = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    expect(detectSafeMimeFromBuffer(jpgBuf, '', '')).toBe('image/jpeg');

    // WhatsApp WebP image mislabeled as .jpg
    const webpBuf = Buffer.from('RIFF\x24\x00\x00\x00WEBPVP8 ', 'latin1');
    expect(detectSafeMimeFromBuffer(webpBuf, 'image/jpeg', '.jpg')).toBe('image/webp');

    // iPhone HEIC container (major brand heic)
    const heicBuf = Buffer.alloc(24);
    heicBuf.writeUInt32BE(24, 0);
    heicBuf.write('ftypheic', 4, 'ascii');
    expect(detectSafeMimeFromBuffer(heicBuf, 'application/octet-stream', '')).toBe('image/heic');

    // Samsung HEIF container (major brand mif1)
    const heifBuf = Buffer.alloc(24);
    heifBuf.writeUInt32BE(24, 0);
    heifBuf.write('ftypmif1', 4, 'ascii');
    expect(detectSafeMimeFromBuffer(heifBuf, '', '.heif')).toBe('image/heif');

    // Compatible brand fallback inside ftyp box
    const compatHeic = Buffer.alloc(24);
    compatHeic.writeUInt32BE(24, 0);
    compatHeic.write('ftypmp42', 4, 'ascii');
    compatHeic.write('heic', 16, 'ascii');
    expect(detectSafeMimeFromBuffer(compatHeic, '', '')).toBe('image/heic');
  });

  it('validates plain text / markdown buffers and rejects binary payloads containing NUL bytes', () => {
    const arText = Buffer.from('درس الصدق والأمانة في السنة النبوية', 'utf8');
    expect(isPlainTextBuffer(arText)).toBe(true);
    expect(detectSafeMimeFromBuffer(arText, 'text/plain', '.txt')).toBe('text/plain');
    expect(detectSafeMimeFromBuffer(arText, 'text/markdown', '.md')).toBe('text/markdown');

    const binarySpoof = Buffer.from([0x48, 0x65, 0x6c, 0x00, 0x6f]);
    expect(isPlainTextBuffer(binarySpoof)).toBe(false);
    expect(detectSafeMimeFromBuffer(binarySpoof, 'text/plain', '.txt')).toBeNull();
    expect(isPlainTextBuffer(Buffer.alloc(0))).toBe(false);
  });

  it('extracts UTF-8 Arabic & English paragraphs cleanly from a real compressed .docx ZIP buffer', async () => {
    const zip = new JSZip();
    zip.file(
      'word/document.xml',
      `<?xml version="1.0" encoding="UTF-8"?>
      <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
        <w:body>
          <w:p><w:r><w:t>عنوان الدرس: قيمة الصدق &amp; الأمانة</w:t></w:r></w:p>
          <w:p><w:r><w:t>الهدف الأول:</w:t><w:tab/><w:t>&lt;أن يعرّف الطالب الصدق&gt;</w:t></w:r></w:p>
        </w:body>
      </w:document>`
    );
    const docxBuf = Buffer.from(await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' }));

    expect(detectSafeMimeFromBuffer(docxBuf, '', '.docx')).toBe(
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    );

    const extracted = extractDocxPlainText(docxBuf);
    expect(extracted).toContain('عنوان الدرس: قيمة الصدق & الأمانة');
    expect(extracted).toContain('<أن يعرّف الطالب الصدق>');

    const prepared = prepareValidatedUploadFile('تحضير.docx', '', docxBuf);
    expect(prepared.ok).toBe(true);
    if (prepared.ok) {
      expect(prepared.file.mimetype).toBe('text/plain');
      expect(prepared.file.buffer.toString('utf8')).toContain('قيمة الصدق & الأمانة');
    }
  });

  it('rejects blocked executable/script extensions and corrupted/non-DOCX archives cleanly', async () => {
    const fakePng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const exeRes = prepareValidatedUploadFile('payload.exe', 'application/octet-stream', fakePng);
    expect(exeRes.ok).toBe(false);

    const svgRes = prepareValidatedUploadFile('diagram.svg', 'image/svg+xml', Buffer.from('<svg></svg>'));
    expect(svgRes.ok).toBe(false);

    const htmlRes = prepareValidatedUploadFile('notes.html', 'text/html', Buffer.from('<h1>Hi</h1>'));
    expect(htmlRes.ok).toBe(false);

    // Valid ZIP missing word/document.xml fails DOCX extraction gracefully
    const emptyZip = new JSZip();
    emptyZip.file('other.txt', 'not a docx');
    const nonDocxBuf = Buffer.from(await emptyZip.generateAsync({ type: 'uint8array' }));
    expect(extractDocxPlainText(nonDocxBuf)).toBeNull();
    const badDocxRes = prepareValidatedUploadFile('broken.docx', '', nonDocxBuf);
    expect(badDocxRes.ok).toBe(false);
  });

  it('recovers Multer latin1-garbled Arabic filenames, strips directory traversal, and assigns fallback extensions', () => {
    const originalArabic = 'درس_التوحيد.pdf';
    const latin1Garbled = Buffer.from(originalArabic, 'utf8').toString('latin1');
    expect(normalizeUploadedFilename(latin1Garbled, 'application/pdf')).toBe(originalArabic);

    // Strips path traversal components
    expect(normalizeUploadedFilename('../../etc/passwd', 'application/pdf')).toBe('passwd.pdf');

    // Assigns canonical fallback extensions for extensionless mobile picker uploads
    expect(normalizeUploadedFilename('image_picker_123', 'image/webp')).toBe('image_picker_123.webp');
    expect(normalizeUploadedFilename('camera_shot', 'image/heic')).toBe('camera_shot.heic');
    expect(normalizeUploadedFilename(undefined, 'image/jpeg')).toBe('lesson_file.jpg');
  });
});

describe('AI JSON Parsing, Malformed JSON Repair & Error Classification Helpers', () => {
  beforeEach(() => {
    resetGeminiModelCooldownsForTest();
  });

  it('parses fenced JSON, prose-wrapped JSON, trailing commas, unescaped newlines, and missing opening quotes', () => {
    // Markdown fenced JSON
    expect(parseJsonSafe('```json\n{"title": "الصدق", "count": 3}\n```', {})).toEqual({
      title: 'الصدق',
      count: 3,
    });

    // Prose preamble/postamble around JSON object
    expect(parseJsonSafe('إليك النتيجة:\n{"ok": true, "score": 95}\nبالتوفيق!', {})).toEqual({
      ok: true,
      score: 95,
    });

    // Trailing comma + unescaped literal newline inside string + missing opening quote
    const malformed = `{
      "title": "درس الأمانة",
      "hint": عكس الخيانة",
      "summary": "السطر الأول
السطر الثاني",
    }`;
    const repaired = repairMalformedJson(malformed);
    expect(() => JSON.parse(repaired)).not.toThrow();

    const parsed = parseJsonSafe<{ title: string; hint: string; summary: string }>(malformed, {
      title: '',
      hint: '',
      summary: '',
    });
    expect(parsed.title).toBe('درس الأمانة');
    expect(parsed.hint).toBe('عكس الخيانة');
    expect(parsed.summary).toBe('السطر الأول\nالسطر الثاني');

    // Empty input returns provided fallback; unrecoverable garbage throws localized Arabic error
    expect(parseJsonSafe('   ', { fallback: true })).toEqual({ fallback: true });
    expect(() => parseJsonSafe('not json at all!!!', {})).toThrow(/JSON/);
  });

  it('parses AI Suite JSON envelopes and rejects non-JSON text cleanly', () => {
    expect(safeParseSuiteJson<{ grade: number }>('```json\n{"grade": 18}\n```')).toEqual({ grade: 18 });
    expect(safeParseSuiteJson<{ ok: boolean }>('Result: {"ok": true} done')).toEqual({ ok: true });
    expect(() => safeParseSuiteJson('plain text without braces')).toThrow('AI_INVALID_JSON');
  });

  it('classifies quota, daily-quota, transient, and 503 errors accurately and clamps retry delays', () => {
    const rpmErr = Object.assign(new Error('429 Too Many Requests retry in 15s'), { status: 429 });
    expect(isQuotaError(rpmErr)).toBe(true);
    expect(isDailyQuotaError(rpmErr)).toBe(false);
    expect(isTransientApiError(rpmErr)).toBe(true);

    const dailyErr = new Error('RESOURCE_EXHAUSTED GenerateRequestsPerDayPerProjectPerModel retry in 7200s');
    expect(isQuotaError(dailyErr)).toBe(true);
    expect(isDailyQuotaError(dailyErr)).toBe(true);
    expect(parseQuotaRetryMs(dailyErr)).toBe(7200 * 1000);

    // Clamps retry delay between 1 hour minimum and 4 hours maximum
    expect(parseQuotaRetryMs(new Error('retry in 30s'))).toBe(60 * 60 * 1000);
    expect(parseQuotaRetryMs(new Error('retry in 99999s'))).toBe(4 * 60 * 60 * 1000);

    const highDemandErr = Object.assign(new Error('503 UNAVAILABLE high demand'), { status: 503 });
    expect(isServiceUnavailableError(highDemandErr)).toBe(true);
    expect(isTransientApiError(highDemandErr)).toBe(true);
    expect(isQuotaError(highDemandErr)).toBe(false);

    // Non-transient validation error
    const badReqErr = Object.assign(new Error('400 INVALID_ARGUMENT'), { status: 400 });
    expect(isTransientApiError(badReqErr)).toBe(false);

    // Cooldown tracking activates on 503 failure
    recordGeminiModelFailure('gemini-4-hydrogen', highDemandErr);
    expect(isGeminiModelInCooldown('gemini-4-hydrogen')).toBe(true);
    expect(isGeminiModelInCooldown('gemini-3.5-flash-lite')).toBe(false);
  });
});

describe('Lesson Plan Timeline, Official Prep Normalization & Competition Question Helpers', () => {
  it('scales lesson timeline and official prep table rows to match exact target duration minutes', () => {
    const basePlan = {
      objectives: [],
      warmUp: { hook: '', minutes: 5, teacherPrompt: '', origin: 'source' as const },
      priorKnowledge: { questions: [], connectionNote: '' },
      contentStages: [],
      strategies: [],
      activities: [],
      realLifeApplications: [],
      criticalQuestions: [],
      formativeAssessment: [],
      summativeAssessment: [],
      homework: { optional: false, task: '', estimatedMinutes: 10 },
      timeline: [
        { id: 't1', phase: 'التهيئة', minutes: 10, teacherRole: '', studentRole: '', strategy: '' },
        { id: 't2', phase: 'الشرح', minutes: 30, teacherRole: '', studentRole: '', strategy: '' },
        { id: 't3', phase: 'التقويم', minutes: 20, teacherRole: '', studentRole: '', strategy: '' },
      ],
      officialPrepForm: {
        subject: 'التربية الدينية',
        lessonTitle: 'الصدق',
        grade: 'الصف السابع',
        date: '   ',
        durationMinutes: 60,
        thinkingLevel: 'التحليل',
        rows: [
          { id: 'r1', objective: '1', bloomLevel: 'تذكر', method: 'حوار', stepsAndActivities: '', examplesAndCitations: '', aidsAndDocuments: '', minutes: 10, assessment: '' },
          { id: 'r2', objective: '2', bloomLevel: 'فهم', method: 'تعاوني', stepsAndActivities: '', examplesAndCitations: '', aidsAndDocuments: '', minutes: 25, assessment: '' },
          { id: 'r3', objective: '3', bloomLevel: 'تطبيق', method: 'نشاط', stepsAndActivities: '', examplesAndCitations: '', aidsAndDocuments: '', minutes: 25, assessment: '' },
        ],
        homeworkActivities: [],
        teacherNotes: [],
      },
    } as LessonPlan;

    // Scale down from 60 min -> 35 min
    const scaledTimeline = normalizeTimelineMinutes(basePlan, 35);
    const timelineSum = scaledTimeline.timeline.reduce((acc, b) => acc + b.minutes, 0);
    expect(timelineSum).toBe(35);
    expect(scaledTimeline.timeline.every((b) => b.minutes >= 2)).toBe(true);

    // Scale up to 50 min and verify blank date defaults to YYYY-MM-DD
    const scaledPrep = normalizeOfficialPrepMinutes(basePlan, 50);
    const prepSum = scaledPrep.officialPrepForm!.rows.reduce((acc, r) => acc + r.minutes, 0);
    expect(prepSum).toBe(50);
    expect(scaledPrep.officialPrepForm!.durationMinutes).toBe(50);
    expect(scaledPrep.officialPrepForm!.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('normalizes raw AI competition questions with valid Bloom tiers, rounded points, time bounds, and safe fallbacks', () => {
    const normalized = normalizeGeneratedCompetitionQuestion(
      {
        type: 'invalid_type_from_llm',
        bloomLevel: 'create', // not in allowedBloomLevels -> should rotate into allowed list
        points: 173, // rounds to nearest 50 -> 150
        timeLimitSeconds: 5, // below 15s floor -> falls back to recommended
        prompt: '  ما أثر الصدق في بناء الثقة داخل الصف؟  ',
        options: ['يقوّي الثقة', 'يضعف التعاون'],
        correctIndex: 0,
      },
      0,
      'single_choice',
      30,
      true,
      ['understand', 'apply', 'analyze']
    );

    expect(normalized.type).toBe('single_choice');
    expect(normalized.bloomLevel).toBe('understand');
    expect(normalized.points).toBe(150);
    expect(normalized.timeLimitSeconds).toBeGreaterThanOrEqual(30);
    expect(normalized.prompt).toBe('ما أثر الصدق في بناء الثقة داخل الصف؟');
    expect(normalized.category).toBe('المفاهيم الأساسية');
  });
});

describe('Arabic TTS Normalization, Narration Chunking & WAV Audio Stitching Helpers', () => {
  it('detects dominant Arabic text and normalizes English acronyms, Bloom keys, URLs, and prophetic salutations for TTS', () => {
    expect(hasDominantArabic('درس مكارم الأخلاق في الإسلام')).toBe(true);
    expect(hasDominantArabic('Introduction to Physics and Motion')).toBe(false);
    expect(hasDominantArabic('قصير')).toBe(false);

    const cleaned = normalizeTextForArabicTts(
      'قال رسول الله (ص): إن الصدق يهدي إلى البر. راجع PDF على https://example.com مستوى analyze **مهم**'
    );
    expect(cleaned).toContain('صلى الله عليه وآله وسلم');
    expect(cleaned).toContain('ملف بي دي إف');
    expect(cleaned).toContain('التحليل');
    expect(cleaned).not.toContain('https://example.com');
    expect(cleaned).not.toContain('**');
  });

  it('splits long Arabic narrations cleanly at sentence boundaries without exceeding maxChars or maxChunks', () => {
    expect(splitNarrationIntoTtsChunks('   ')).toEqual([]);
    const sentences = Array.from(
      { length: 8 },
      (_, i) => `هذه الجملة التعليمية رقم ${i + 1} تشرح قيمة الصدق والأمانة بوضوح للطلبة.`
    ).join(' ');

    const chunks = splitNarrationIntoTtsChunks(sentences, 160, 3);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.length).toBeLessThanOrEqual(3);
    expect(chunks.every((c) => c.length <= 160)).toBe(true);
  });

  it('wraps raw PCM into valid RIFF/WAVE headers, respects rate hints, and concatenates multiple WAV buffers accurately', () => {
    const pcm1 = Buffer.alloc(400, 0x11);
    const pcm2 = Buffer.alloc(600, 0x22);

    const wav1 = ensureWavBuffer(pcm1, 'audio/L16;rate=24000');
    expect(wav1.toString('ascii', 0, 4)).toBe('RIFF');
    expect(wav1.toString('ascii', 8, 12)).toBe('WAVE');
    expect(wav1.readUInt32LE(24)).toBe(24000);
    expect(wav1.length).toBe(44 + pcm1.length);

    // Passing an existing WAV returns it unchanged
    expect(ensureWavBuffer(wav1, 'audio/wav')).toBe(wav1);

    const wav2 = wrapRawPcmAsWav(pcm2, 24000, 1, 16);
    const merged = concatenateWavBuffers([wav1, wav2]);
    expect(merged.toString('ascii', 0, 4)).toBe('RIFF');
    expect(merged.toString('ascii', 8, 12)).toBe('WAVE');
    expect(merged.length).toBe(44 + pcm1.length + pcm2.length);
    expect(merged.readUInt32LE(4)).toBe(36 + pcm1.length + pcm2.length);
    expect(merged.readUInt32LE(40)).toBe(pcm1.length + pcm2.length);

    const sliced = extractWavDataSlice(merged);
    expect(sliced?.pcmData.length).toBe(1000);
    expect(extractWavDataSlice(Buffer.from('not-a-wav'))).toBeNull();
  });
});

describe('Module Content Extractor: Copy Text, Export Actions & Share Routing', () => {
  const sampleProject = {
    id: 'proj_extract_1',
    ownerId: 'u1',
    title: 'قيمة الإخلاص في العمل',
    subject: 'التربية الدينية',
    stage: 'المتوسطة',
    grade: 'الصف الثامن',
    semester: 'الأول',
    durationMinutes: 45,
    studentLevel: 'متوسط',
    language: 'ar',
    lessonType: 'درس تفاعلي',
    requestedSlides: 6,
    interactivityLevel: 'medium',
    teachingStyle: 'التعلم النشط',
    status: 'ready',
    isShared: true,
    shareToken: 'tok_abc123',
    revisionCount: 2,
    designConfig: {
      templateId: 'royal_navy',
      primaryColor: '#0B1F3A',
      accentColor: '#C6A253',
      backgroundColor: '#F8FAFC',
      textColor: '#0B1F3A',
      fontFamily: 'Cairo',
      fontSize: 'standard',
      slideDensity: 'balanced',
      imageStyle: 'editorial',
      motionLevel: 'subtle',
      visualTone: 'formal',
    },
    analysis: {
      suggestedTitle: 'قيمة الإخلاص في العمل',
      suggestedSubject: 'التربية الدينية',
      suggestedStage: 'المتوسطة',
      suggestedGrade: 'الصف الثامن',
      suggestedLessonType: 'درس تفاعلي',
      isReligiousSubject: true,
      summary: 'يشرح الدرس مفهوم الإخلاص وأثره في قبول الأعمال.',
      pageCountEstimate: 2,
      unreadablePages: [],
      unreadablePagesReport: '',
      mainIdeas: [{ title: 'الإخلاص شرط القبول', details: 'توجيه النية لله وحده', pageRef: '1' }],
      concepts: [{ term: 'الإخلاص', definition: 'قصد وجه الله وحده', pageRef: '1', origin: 'source' }],
      examples: [],
      sourceQuestions: [],
      quotes: [],
      suggestedObjectives: ['أن يعرّف الطالب الإخلاص'],
      sourceVerificationNote: '',
    },
    lessonPlan: {
      objectives: [{ id: 'o1', domain: 'cognitive', text: 'أن يعرّف الطالب الإخلاص بدقة', origin: 'source' }],
      warmUp: { hook: 'لماذا نعمل الخير بصمت؟', minutes: 5, teacherPrompt: '', origin: 'source' },
      priorKnowledge: { questions: [], connectionNote: '' },
      contentStages: [{ id: 's1', title: 'مفهوم الإخلاص', summary: 'تصفية النية', keyPoints: ['الإخلاص سر النجاح'], pageRef: '1', origin: 'source' }],
      strategies: ['الحوار والمناقشة'],
      activities: [{ id: 'a1', title: 'نشاط الموقف الصفي', mode: 'pairs', minutes: 10, instructions: 'ناقش مع زميلك', expectedOutcome: 'استنتاج', origin: 'source' }],
      realLifeApplications: ['مساعدة زميل محتاج دون تفاخر'],
      criticalQuestions: [{ question: 'كيف نحمي أعمالنا من الرياء؟', expectedInsight: 'بمراقبة النية', origin: 'source' }],
      formativeAssessment: ['اذكر مثالًا على الإخلاص'],
      summativeAssessment: [],
      homework: { optional: false, task: 'اكتب قصة قصيرة عن الإخلاص', estimatedMinutes: 10 },
      timeline: [],
    },
    presentation: {
      slides: [
        { id: 'sl1', slideNumber: 1, layout: 'cover', title: 'قيمة الإخلاص', bullets: ['النية الصادقة'], speakerNotes: 'ابدأ بسؤال مشوّق', origin: 'source' },
      ],
    },
    questionBank: [
      { id: 'q1', type: 'mcq', bloomLevel: 'understand', difficulty: 'easy', question: 'ما معنى الإخلاص؟', options: ['قصد وجه الله', 'التفاخر'], answer: 'قصد وجه الله', explanation: '', origin: 'source' },
    ],
  } as unknown as LessonProject;

  it('returns tailored export action definitions per module and respects lightweight index flags', () => {
    const planActions = getModuleExportActions('plan', sampleProject);
    expect(planActions.map((a) => a.format)).toEqual(['docx', 'pdf', 'summary_pdf', 'worksheet_docx']);

    const slideActions = getModuleExportActions('presentation', sampleProject);
    expect(slideActions.map((a) => a.format)).toEqual(['pptx', 'txt']);

    const questionActions = getModuleExportActions('questions', sampleProject);
    expect(questionActions.map((a) => a.format)).toEqual(['xlsx', 'csv', 'txt']);

    // Empty competition returns no export actions
    expect(getModuleExportActions('competition', sampleProject)).toEqual([]);
  });

  it('builds student direct share URLs with tab routing and returns null when sharing is disabled', () => {
    const shareUrl = getModuleShareUrl(sampleProject, 'presentation');
    expect(shareUrl).toContain('share=tok_abc123');
    expect(shareUrl).toContain('tab=slides');

    const unshared = { ...sampleProject, isShared: false };
    expect(getModuleShareUrl(unshared, 'presentation')).toBeNull();
  });

  it('extracts structured Arabic and English copy text for plan, presentation, questions, mindmap, and coach modules', () => {
    const planText = buildModuleCopyText(sampleProject, 'plan', 'ar');
    expect(planText).toContain('【خطة الدرس المعتمدة】');
    expect(planText).toContain('أن يعرّف الطالب الإخلاص بدقة');
    expect(planText).toContain('اكتب قصة قصيرة عن الإخلاص');

    const slideText = buildModuleCopyText(sampleProject, 'presentation', 'en');
    expect(slideText).toContain('[Presentation Deck — 1 Slides]');
    expect(slideText).toContain('[Speaker Notes]: ابدأ بسؤال مشوّق');

    const qText = buildModuleCopyText(sampleProject, 'questions', 'ar');
    expect(qText).toContain('ما معنى الإخلاص؟');
    expect(qText).toContain('قصد وجه الله');

    const mindmapText = buildModuleCopyText(sampleProject, 'mindmap', 'ar');
    expect(mindmapText).toContain('الإخلاص: قصد وجه الله وحده');

    const coachText = buildModuleCopyText(sampleProject, 'classroom-coach', 'ar');
    expect(coachText).toContain('كيف نحمي أعمالنا من الرياء؟');
  });
});

describe('AI Suite Services: Deterministic Local Fallbacks & Twelver Salutation Enforcement', () => {
  const prevEnv = {
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GROQ_API_KEY: process.env.GROQ_API_KEY,
    NVIDIA_API_KEY: process.env.NVIDIA_API_KEY,
    COHERE_API_KEY: process.env.COHERE_API_KEY,
    MISTRAL_API_KEY: process.env.MISTRAL_API_KEY,
    OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY,
    OPENAI_API_KEY: process.env.OPENAI_API_KEY,
  };

  beforeEach(() => {
    resetBackupProviderCooldownsForTest();
    delete process.env.GEMINI_API_KEY;
    delete process.env.GROQ_API_KEY;
    delete process.env.NVIDIA_API_KEY;
    delete process.env.COHERE_API_KEY;
    delete process.env.MISTRAL_API_KEY;
    delete process.env.OPENROUTER_API_KEY;
    delete process.env.OPENAI_API_KEY;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    resetBackupProviderCooldownsForTest();
    if (prevEnv.GEMINI_API_KEY !== undefined) process.env.GEMINI_API_KEY = prevEnv.GEMINI_API_KEY;
    else delete process.env.GEMINI_API_KEY;
    if (prevEnv.GROQ_API_KEY !== undefined) process.env.GROQ_API_KEY = prevEnv.GROQ_API_KEY;
    else delete process.env.GROQ_API_KEY;
    if (prevEnv.NVIDIA_API_KEY !== undefined) process.env.NVIDIA_API_KEY = prevEnv.NVIDIA_API_KEY;
    else delete process.env.NVIDIA_API_KEY;
    if (prevEnv.COHERE_API_KEY !== undefined) process.env.COHERE_API_KEY = prevEnv.COHERE_API_KEY;
    else delete process.env.COHERE_API_KEY;
    if (prevEnv.MISTRAL_API_KEY !== undefined) process.env.MISTRAL_API_KEY = prevEnv.MISTRAL_API_KEY;
    else delete process.env.MISTRAL_API_KEY;
    if (prevEnv.OPENROUTER_API_KEY !== undefined) process.env.OPENROUTER_API_KEY = prevEnv.OPENROUTER_API_KEY;
    else delete process.env.OPENROUTER_API_KEY;
    if (prevEnv.OPENAI_API_KEY !== undefined) process.env.OPENAI_API_KEY = prevEnv.OPENAI_API_KEY;
    else delete process.env.OPENAI_API_KEY;
  });

  it('produces valid structured fallback tracks, parent cards, voice blueprints, and worksheet grades when offline/unconfigured', async () => {
    const diff = await generateDifferentiatedTracks({
      title: 'أخلاق النبي محمد صلى الله عليه وسلم',
      subject: 'التربية الدينية',
      grade: 'الصف السابع',
      language: 'ar',
      summary: 'الاقتداء بالرسول ﷺ في الصدق والأمانة.',
      objectives: ['أن يذكر الطالب مثالين على الصدق', 'أن يطبّق الأمانة في الصف'],
      keyConcepts: ['الصدق', 'الأمانة'],
    });
    expect(diff.provider).toBe('local-fallback');
    expect(diff.differentiation.tracks.map((t) => t.tier)).toEqual(['support', 'standard', 'enrichment']);
    expect(diff.differentiation.tracks[0].simplifiedExplanation).toContain('صلى الله عليه وآله وسلم');

    const parent = await generateParentSummaryCard({
      title: 'سيرة النبي صلى الله عليه وسلم',
      subject: 'التربية الدينية',
      grade: 'الصف السادس',
      teacherName: 'أ. علي',
      schoolName: 'مدرسة النور',
      language: 'ar',
      summary: 'تعلمنا الصدق من سيرة الرسول ﷺ.',
      objectives: ['فهم قيمة الصدق'],
      homework: 'مناقشة موقف صادق مع الأسرة',
    });
    expect(parent.provider).toBe('local-fallback');
    expect(parent.card.whatsappMessage).toContain('صلى الله عليه وآله وسلم');
    expect(parent.card.whatsappMessage).not.toContain('صلى الله عليه وسلم');

    const voice = await generateVoiceLessonBlueprint({
      transcript: 'أريد تحضير درس عن بر الوالدين للصف الخامس مدته 40 دقيقة مع نشاط جماعي وسؤال تقويمي',
      preferredSubject: 'التربية الدينية',
      preferredGrade: 'الصف الخامس',
      language: 'ar',
    });
    expect(voice.provider).toBe('local-fallback');
    expect(voice.blueprint.durationMinutes).toBeGreaterThanOrEqual(30);
    expect(voice.blueprint.objectives.length).toBeGreaterThanOrEqual(2);
    expect(voice.blueprint.teachingSteps.length).toBeGreaterThanOrEqual(2);

    const graded = await gradeStudentWorksheet({
      lessonTitle: 'درس الصدق',
      subject: 'التربية الدينية',
      studentName: 'حسن',
      language: 'ar',
      referenceQuestions: [{ question: 'عرّف الصدق', modelAnswer: 'مطابقة القول للواقع', marks: 10 }],
      images: [{ mimeType: 'image/jpeg', base64: Buffer.from('fakeimg').toString('base64') }],
    });
    expect(graded.provider).toBe('local-fallback');
    expect(graded.grading.maxScore).toBeGreaterThanOrEqual(1);
    expect(graded.grading.studentNameDetected).toBe('حسن');
    expect(graded.grading.items.length).toBeGreaterThanOrEqual(1);
  });

  it('enables Eco Free Mode by default and allows explicit opt-out via AI_ECO_FREE_MODE=false', () => {
    const prev = process.env.AI_ECO_FREE_MODE;
    try {
      delete process.env.AI_ECO_FREE_MODE;
      expect(isEcoFreeModeEnabled()).toBe(true);
      process.env.AI_ECO_FREE_MODE = 'true';
      expect(isEcoFreeModeEnabled()).toBe(true);
      process.env.AI_ECO_FREE_MODE = 'false';
      expect(isEcoFreeModeEnabled()).toBe(false);
    } finally {
      if (prev === undefined) delete process.env.AI_ECO_FREE_MODE;
      else process.env.AI_ECO_FREE_MODE = prev;
    }
  });

  it('routes Eco Free Mode across Groq -> NVIDIA NIM -> Cohere -> Mistral and parses preferences', () => {
    expect(parseAiAgentPreference('nvidia')).toBe('nvidia');
    expect(parseAiAgentPreference('cohere')).toBe('cohere');
    expect(parseAiAgentPreference('mistral')).toBe('mistral');
    expect(parseAiAgentPreference('cerebras')).toBe('auto');
    expect(getPreferredEcoFreeProvider()).toBeNull();

    process.env.GROQ_API_KEY = 'gsk_test_groq_key_12345';
    process.env.NVIDIA_API_KEY = 'nvapi-test_nvidia_key_12345';
    process.env.COHERE_API_KEY = 'coh_test_cohere_key_12345';
    process.env.MISTRAL_API_KEY = 'msk_test_mistral_key_12345';

    expect(getPreferredEcoFreeProvider()).toBe('groq');

    setBackupProviderCooldown('groq', 60_000);
    expect(getPreferredEcoFreeProvider()).toBe('nvidia');

    setBackupProviderCooldown('nvidia', 60_000);
    expect(getPreferredEcoFreeProvider()).toBe('cohere');

    setBackupProviderCooldown('cohere', 60_000);
    expect(getPreferredEcoFreeProvider()).toBe('mistral');

    setBackupProviderCooldown('mistral', 60_000);
    expect(getPreferredEcoFreeProvider()).toBeNull();

    const snapshot = getActiveAiPlatformSnapshot({ configured: false, inCooldown: false });
    expect(snapshot.providers.map((p) => p.id)).toEqual([
      'gemini',
      'groq',
      'nvidia',
      'cohere',
      'mistral',
      'openrouter',
      'openai',
    ]);
    expect(snapshot.agents.some((a) => a.id === 'nvidia' && a.available)).toBe(true);
    expect(snapshot.agents.some((a) => a.id === 'cohere' && a.available)).toBe(true);
    expect(snapshot.agents.some((a) => a.id === 'mistral' && a.available)).toBe(true);
  });

  it('automatically fails over from Groq (429) -> NVIDIA NIM (429) -> Cohere (200) via trusted HTTPS endpoints', async () => {
    process.env.GROQ_API_KEY = 'gsk_test_groq_key_12345';
    process.env.NVIDIA_API_KEY = 'nvapi-test_nvidia_key_12345';
    process.env.COHERE_API_KEY = 'coh_test_cohere_key_12345';

    const calledUrls: string[] = [];
    const nvidiaRequestedModels: string[] = [];
    const cohereRequestedModels: string[] = [];
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      calledUrls.push(url);

      if (url.includes('/models')) {
        if (url.startsWith('https://integrate.api.nvidia.com/')) {
          return new Response(
            JSON.stringify({
              data: [
                { id: 'nvidia/nv-embedqa-e5-v5' },
                { id: 'nvidia/llama-3.1-nemoguard-8b-content-safety' },
                { id: 'meta/llama-3.2-90b-vision-instruct' },
                { id: 'qwen/qwen2.5-72b-instruct' },
                { id: 'meta/llama-3.3-70b-instruct' },
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (url.startsWith('https://api.cohere.com/')) {
          return new Response(
            JSON.stringify({
              models: [
                { name: 'embed-v4.0', endpoints: ['embed'] },
                { name: 'command-r-08-2024', endpoints: ['chat'] },
                { name: 'command-a-03-2025', endpoints: ['chat'] },
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(JSON.stringify({ data: [{ id: 'llama-3.3-70b-versatile' }] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (url === 'https://api.groq.com/openai/v1/chat/completions') {
        return new Response('rate limit exceeded', { status: 429 });
      }
      if (url === 'https://integrate.api.nvidia.com/v1/chat/completions') {
        const body = JSON.parse(String(init?.body || '{}')) as { model?: string };
        if (body.model) nvidiaRequestedModels.push(body.model);
        return new Response('rate limit exceeded', { status: 429 });
      }
      if (url === 'https://api.cohere.ai/compatibility/v1/chat/completions') {
        const body = JSON.parse(String(init?.body || '{}')) as { model?: string };
        if (body.model) cohereRequestedModels.push(body.model);
        return new Response(
          JSON.stringify({
            choices: [{ message: { content: '{"title":"الصدق","ok":true}' } }],
            usage: { total_tokens: 72 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return new Response('unexpected url', { status: 500 });
    });

    const result = await generateWithBackupProviders({
      taskName: 'unit_test_cohere_failover',
      prompt: 'Generate valid JSON',
      expectJson: true,
    });

    expect(fetchMock).toHaveBeenCalled();
    expect(result.providerId).toBe('cohere');
    expect(result.model).toBe('command-a-03-2025');
    expect(nvidiaRequestedModels).toEqual(['meta/llama-3.3-70b-instruct']);
    expect(cohereRequestedModels).toEqual(['command-a-03-2025']);
    expect(result.tokensUsed).toBe(72);
    expect(JSON.parse(result.text)).toEqual({ title: 'الصدق', ok: true });
    expect(calledUrls).toContain('https://api.groq.com/openai/v1/chat/completions');
    expect(calledUrls).toContain('https://integrate.api.nvidia.com/v1/chat/completions');
    expect(calledUrls).toContain('https://api.cohere.ai/compatibility/v1/chat/completions');
  });
});
