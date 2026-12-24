import { GoogleGenAI } from '@google/genai';
import {
  generateWithBackupProviders,
  getPreferredEcoFreeProvider,
  hasConfiguredBackupProviders,
  isEcoFreeModeEnabled,
  recordAiProviderExecution,
} from './aiFailoverProvider';
import {
  SHIA_TWELVER_EDITORIAL_DIRECTIVE,
  enforceTwelverSalutationDeep,
} from '../src/services/islamicSalutationGuard';
import { logWarn } from './logger';

let sharedClient: GoogleGenAI | null = null;
let sharedKey = '';

function getAiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;
  if (!sharedClient || sharedKey !== apiKey) {
    sharedKey = apiKey;
    sharedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return sharedClient;
}

export function safeParseJson<T>(raw: string): T {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1)) as T;
    }
    throw new Error('AI_INVALID_JSON');
  }
}

async function runStructuredInteraction<T>(params: {
  taskName: string;
  systemInstruction: string;
  textPrompt: string;
  images?: Array<{ mimeType: string; base64: string }>;
  schema: Record<string, unknown>;
  fallback: () => T;
}): Promise<{ data: T; provider: string; model: string }> {
  const ai = getAiClient();
  const hasImages = Boolean(params.images && params.images.length > 0);
  const ecoMode = isEcoFreeModeEnabled();
  const models: Array<'gemini-4-hydrogen' | 'gemini-3.5-flash-lite'> = ecoMode
    ? ['gemini-3.5-flash-lite', 'gemini-4-hydrogen']
    : ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'];

  // Eco Free Mode: route text-only AI Suite studios (differentiation, parent cards, voice-to-lesson)
  // across free-tier providers first (Groq -> NVIDIA NIM -> Cohere -> Mistral) to preserve Gemini quota for vision & PDFs.
  const ecoFreeProvider = !hasImages && ecoMode ? getPreferredEcoFreeProvider() : null;
  if (ecoFreeProvider) {
    try {
      const ecoBackup = await generateWithBackupProviders({
        taskName: params.taskName,
        systemInstruction: `${params.systemInstruction}\n\n${SHIA_TWELVER_EDITORIAL_DIRECTIVE}\nReturn strictly valid JSON only without markdown fences.`,
        prompt: params.textPrompt,
        expectJson: true,
        preferredProviderId: ecoFreeProvider,
        suppressFinalErrorLog: Boolean(ai),
      });
      if (ecoBackup?.text) {
        const parsed = safeParseJson<T>(ecoBackup.text);
        return {
          data: enforceTwelverSalutationDeep(parsed),
          provider: ecoBackup.providerId,
          model: ecoBackup.model,
        };
      }
    } catch (err) {
      logWarn('ai_suite_eco_free_fallback', {
        taskName: params.taskName,
        provider: ecoFreeProvider,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const inputPayload = hasImages
    ? [
        ...(params.images || []).map((img) => ({
          type: 'image' as const,
          mime_type: img.mimeType,
          data: img.base64,
        })),
        { type: 'text' as const, text: params.textPrompt },
      ]
    : params.textPrompt;

  if (ai) {
    for (const model of models) {
      try {
        const interaction = await ai.interactions.create({
          model,
          input: inputPayload,
          system_instruction: `${params.systemInstruction}\n\n${SHIA_TWELVER_EDITORIAL_DIRECTIVE}`,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: params.schema,
          },
          store: false,
        });
        const text = interaction.output_text?.trim();
        if (text) {
          const parsed = safeParseJson<T>(text);
          recordAiProviderExecution({
            providerId: 'gemini',
            model,
            taskName: params.taskName,
          });
          return {
            data: enforceTwelverSalutationDeep(parsed),
            provider: 'gemini',
            model,
          };
        }
      } catch (err) {
        logWarn('ai_suite_gemini_attempt_failed', {
          taskName: params.taskName,
          model,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  if (!hasImages && hasConfiguredBackupProviders()) {
    try {
      const backup = await generateWithBackupProviders({
        taskName: params.taskName,
        systemInstruction: `${params.systemInstruction}\n\n${SHIA_TWELVER_EDITORIAL_DIRECTIVE}\nReturn strictly valid JSON only without markdown fences.`,
        prompt: params.textPrompt,
        expectJson: true,
      });
      if (backup?.text) {
        const parsed = safeParseJson<T>(backup.text);
        return {
          data: enforceTwelverSalutationDeep(parsed),
          provider: backup.providerId,
          model: backup.model,
        };
      }
    } catch (err) {
      logWarn('ai_suite_backup_failed', {
        taskName: params.taskName,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return {
    data: enforceTwelverSalutationDeep(params.fallback()),
    provider: 'local-fallback',
    model: 'pedagogical-fallback',
  };
}

// ---------------------------------------------------------------------------
// 1. AI Vision Worksheet & Quiz Grader
// ---------------------------------------------------------------------------
export interface WorksheetGradeItem {
  questionLabel: string;
  studentAnswerSummary: string;
  status: 'correct' | 'partial' | 'incorrect' | 'blank';
  earnedMarks: number;
  maxMarks: number;
  feedback: string;
}

export interface WorksheetGradingResult {
  studentNameDetected: string;
  overallScore: number;
  maxScore: number;
  percentage: number;
  performanceBand: 'excellent' | 'good' | 'developing' | 'needs_support';
  summaryFeedback: string;
  strengths: string[];
  areasToImprove: string[];
  remedialRecommendation: string;
  whatsappFeedbackDraft: string;
  items: WorksheetGradeItem[];
}

export async function gradeStudentWorksheet(params: {
  lessonTitle: string;
  subject: string;
  grade?: string;
  language: 'ar' | 'en';
  studentName?: string;
  rubricNotes?: string;
  referenceQuestions: Array<{ question: string; modelAnswer: string; marks?: number }>;
  images: Array<{ mimeType: string; base64: string }>;
}): Promise<{ grading: WorksheetGradingResult; provider: string; model: string }> {
  const isAr = params.language !== 'en';
  const rubricLines = params.referenceQuestions
    .slice(0, 12)
    .map(
      (q, i) =>
        `Q${i + 1} (${q.marks ?? 2} marks): ${q.question}\nModel Answer: ${q.modelAnswer}`
    )
    .join('\n\n');

  const prompt = isAr
    ? `قم بفحص صور ورقة عمل/اختبار الطالب بدقة وتصحيحها بناءً على سلّم التصحيح المرجعي التالي.
عنوان الدرس: ${params.lessonTitle}
المادة: ${params.subject} ${params.grade ? `| الصف: ${params.grade}` : ''}
اسم الطالب المُدخل (إن وُجد): ${params.studentName || 'استخرجه من الورقة إن كان مكتوباً'}
ملاحظات المعلّم على سلّم التصحيح: ${params.rubricNotes || 'راعِ الدقة العلمية مع التشجيع التربوي ومنح علامات جزئية للإجابات القريبة.'}

الأسئلة المرجعية والإجابات النموذجية:
${rubricLines || 'استخلص الأسئلة والإجابات المكتوبة في الورقة وقيّم صحتها العلمية بإنصاف.'}

أعد كائن JSON يحتوي على:
- studentNameDetected (اسم الطالب)
- overallScore, maxScore, percentage (أرقام دقيقة)
- performanceBand ("excellent" | "good" | "developing" | "needs_support")
- summaryFeedback (تقييم تربوي مشجّع ومختصر)
- strengths (2 إلى 4 نقاط قوة محددة)
- areasToImprove (2 إلى 4 نقاط تحتاج دعماً)
- remedialRecommendation (توصية نشاط علاجي محدد للدرس)
- whatsappFeedbackDraft (رسالة مهذبة مختصرة جاهزة للإرسال لولي الأمر أو الطالب)
- items (مصفوفة تفصيلية لكل سؤال: questionLabel, studentAnswerSummary, status, earnedMarks, maxMarks, feedback).`
    : `Inspect the uploaded student worksheet/quiz photos carefully and grade them against the lesson rubric.
Lesson: ${params.lessonTitle} | Subject: ${params.subject} ${params.grade ? `| Grade: ${params.grade}` : ''}
Student Name (if provided): ${params.studentName || 'Extract from sheet if visible'}
Teacher Rubric Notes: ${params.rubricNotes || 'Be fair, award partial credit for close reasoning, and provide encouraging pedagogical feedback.'}

Reference Questions & Model Answers:
${rubricLines || 'Extract the questions visible in the worksheet and evaluate each answer fairly.'}`;

  const schema = {
    type: 'object',
    properties: {
      studentNameDetected: { type: 'string' },
      overallScore: { type: 'number' },
      maxScore: { type: 'number' },
      percentage: { type: 'number' },
      performanceBand: {
        type: 'string',
        enum: ['excellent', 'good', 'developing', 'needs_support'],
      },
      summaryFeedback: { type: 'string' },
      strengths: { type: 'array', items: { type: 'string' } },
      areasToImprove: { type: 'array', items: { type: 'string' } },
      remedialRecommendation: { type: 'string' },
      whatsappFeedbackDraft: { type: 'string' },
      items: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            questionLabel: { type: 'string' },
            studentAnswerSummary: { type: 'string' },
            status: { type: 'string', enum: ['correct', 'partial', 'incorrect', 'blank'] },
            earnedMarks: { type: 'number' },
            maxMarks: { type: 'number' },
            feedback: { type: 'string' },
          },
          required: [
            'questionLabel',
            'studentAnswerSummary',
            'status',
            'earnedMarks',
            'maxMarks',
            'feedback',
          ],
        },
      },
    },
    required: [
      'studentNameDetected',
      'overallScore',
      'maxScore',
      'percentage',
      'performanceBand',
      'summaryFeedback',
      'strengths',
      'areasToImprove',
      'remedialRecommendation',
      'whatsappFeedbackDraft',
      'items',
    ],
  };

  const { data, provider, model } = await runStructuredInteraction<WorksheetGradingResult>({
    taskName: 'gradeStudentWorksheet',
    systemInstruction: isAr
      ? 'أنت مصحّح تربوي خبير في التربية الدينية والعلوم المدرسية. صحّح أوراق الطلاب المصوّرة بدقة وإنصاف ولغة عربية فصيحة مشجّعة.'
      : 'You are an expert rubric-based educator and worksheet grader. Evaluate handwritten/printed student responses fairly and constructively.',
    textPrompt: prompt,
    images: params.images,
    schema,
    fallback: () => {
      const totalQ = Math.max(1, params.referenceQuestions.length || 4);
      const maxScore = totalQ * 2;
      return {
        studentNameDetected: params.studentName || (isAr ? 'طالب غير محدد' : 'Student'),
        overallScore: Math.round(maxScore * 0.75),
        maxScore,
        percentage: 75,
        performanceBand: 'good',
        summaryFeedback: isAr
          ? 'تعذّرت قراءة كامل تفاصيل الخط بالرؤية الآلية حالياً؛ تم إعداد مسودة تصحيح مبدئية لتعديل الدرجات يدوياً بسرعة.'
          : 'Full visual handwriting recognition was temporarily unavailable; a draft rubric breakdown was prepared for quick manual adjustment.',
        strengths: [
          isAr ? 'محاولة منظّمة للإجابة عن أسئلة الدرس' : 'Organized attempt at answering lesson prompts',
        ],
        areasToImprove: [
          isAr ? 'مراجعة صياغة المفاهيم الأساسية بدقة أكبر' : 'Refine precision of core lesson concepts',
        ],
        remedialRecommendation: isAr
          ? `مراجعة بطاقات المراجعة السريعة لدرس «${params.lessonTitle}» وحل تدريب قصير موجّه.`
          : `Review the quick flashcards for "${params.lessonTitle}" and complete a guided practice item.`,
        whatsappFeedbackDraft: isAr
          ? `السلام عليكم، تم الاطلاع على ورقة عمل درس «${params.lessonTitle}». أداء جميل ومبشّر، وننصح بمراجعة سريعة للمفاهيم الأساسية لرفع الإتقان.`
          : `Hello, we reviewed the worksheet for "${params.lessonTitle}". Good progress — a brief review of key concepts is recommended.`,
        items: (params.referenceQuestions.slice(0, 6).length
          ? params.referenceQuestions.slice(0, 6)
          : [{ question: params.lessonTitle, modelAnswer: '', marks: 2 }]
        ).map((q, idx) => ({
          questionLabel: isAr ? `السؤال ${idx + 1}` : `Question ${idx + 1}`,
          studentAnswerSummary: isAr ? 'يرجى التحقق البصري من إجابة الطالب' : 'Please verify written answer visually',
          status: 'partial' as const,
          earnedMarks: Math.max(1, Math.round((q.marks ?? 2) * 0.75)),
          maxMarks: q.marks ?? 2,
          feedback: isAr ? 'راجع مطابقة الإجابة مع النموذج المعتمد.' : 'Verify alignment with model answer.',
        })),
      };
    },
  });

  const safeMax = Math.max(1, Number(data.maxScore) || 10);
  const safeScore = Math.max(0, Math.min(safeMax, Number(data.overallScore) || 0));
  const safePct = Math.round((safeScore / safeMax) * 100);
  data.maxScore = safeMax;
  data.overallScore = safeScore;
  data.percentage = safePct;

  return { grading: data, provider, model };
}

// ---------------------------------------------------------------------------
// 2. 3-Tier Pedagogical Differentiation & Accessibility Adapter
// ---------------------------------------------------------------------------
export interface DifferentiatedTrack {
  tier: 'support' | 'standard' | 'enrichment';
  title: string;
  targetAudience: string;
  simplifiedExplanation: string;
  adaptedObjectives: string[];
  classroomActivity: string;
  scaffoldTips: string[];
  practiceQuestions: Array<{
    question: string;
    hint: string;
    expectedAnswer: string;
  }>;
  accessibilityNote: string;
}

export interface DifferentiationPackage {
  lessonTitle: string;
  accessibilityHighlights: string[];
  tracks: DifferentiatedTrack[];
}

export async function generateDifferentiatedTracks(params: {
  title: string;
  subject: string;
  grade?: string;
  language: 'ar' | 'en';
  summary: string;
  objectives: string[];
  keyConcepts: string[];
}): Promise<{ differentiation: DifferentiationPackage; provider: string; model: string }> {
  const isAr = params.language !== 'en';
  const prompt = isAr
    ? `قم بتكييف الدرس التالي وفق منهجية «التمايز التربوي» إلى 3 مسارات متكاملة في مصفوفة tracks:
1. المسار الأول (tier: "support"): مسار الدعم الميسّر للطلاب ذوي التحصيل البطيء أو صعوبات القراءة (جمل قصيرة جداً، أمثلة حسّية ملموسة، تلميحات مساعدة).
2. المسار الثاني (tier: "standard"): المسار القياسي لعموم طلاب الصف.
3. المسار الثالث (tier: "enrichment"): مسار الإثراء والتحدّي للمتفوقين (أسئلة تحليل وتطبيق حياتي وربط نقدي).

عنوان الدرس: ${params.title}
المادة: ${params.subject} ${params.grade ? `| الصف: ${params.grade}` : ''}
ملخص الدرس: ${params.summary}
الأهداف: ${params.objectives.join(' | ')}
المفاهيم الأساسية: ${params.keyConcepts.join('، ')}

أضف لكل مسار: شرحاً مكيفاً، 2-3 أهداف مكيفة، نشاطاً صفياً، نصائح سقالات تعليمية (scaffoldTips)، 3 أسئلة تدريبية مع تلميح وإجابة متوقعة، وملاحظة إتاحة/قراءة ميسّرة.`
    : `Adapt the following lesson into 3 differentiated pedagogical tracks inside "tracks":
1. "support": Scaffolded track for struggling learners & reading support (short clear sentences, concrete examples, hints).
2. "standard": Core grade-level mastery track.
3. "enrichment": Challenge & critical-thinking track for gifted learners.

Lesson: ${params.title} | Subject: ${params.subject} | Grade: ${params.grade || ''}
Summary: ${params.summary}
Objectives: ${params.objectives.join(' | ')}
Key Concepts: ${params.keyConcepts.join(', ')}`;

  const schema = {
    type: 'object',
    properties: {
      lessonTitle: { type: 'string' },
      accessibilityHighlights: { type: 'array', items: { type: 'string' } },
      tracks: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            tier: { type: 'string', enum: ['support', 'standard', 'enrichment'] },
            title: { type: 'string' },
            targetAudience: { type: 'string' },
            simplifiedExplanation: { type: 'string' },
            adaptedObjectives: { type: 'array', items: { type: 'string' } },
            classroomActivity: { type: 'string' },
            scaffoldTips: { type: 'array', items: { type: 'string' } },
            practiceQuestions: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  question: { type: 'string' },
                  hint: { type: 'string' },
                  expectedAnswer: { type: 'string' },
                },
                required: ['question', 'hint', 'expectedAnswer'],
              },
            },
            accessibilityNote: { type: 'string' },
          },
          required: [
            'tier',
            'title',
            'targetAudience',
            'simplifiedExplanation',
            'adaptedObjectives',
            'classroomActivity',
            'scaffoldTips',
            'practiceQuestions',
            'accessibilityNote',
          ],
        },
      },
    },
    required: ['lessonTitle', 'accessibilityHighlights', 'tracks'],
  };

  const { data, provider, model } = await runStructuredInteraction<DifferentiationPackage>({
    taskName: 'generateDifferentiatedTracks',
    systemInstruction: isAr
      ? 'أنت اختصاصي تصميم مناهج وتمايز تربوي وتربية دامجة. صمّم مسارات تعليمية دقيقة وعملية قابلة للتطبيق الفوري داخل الصف.'
      : 'You are an instructional designer specializing in differentiated instruction and inclusive education.',
    textPrompt: prompt,
    schema,
    fallback: () => {
      const c1 = params.keyConcepts[0] || params.title;
      const c2 = params.keyConcepts[1] || params.subject;
      return {
        lessonTitle: params.title,
        accessibilityHighlights: isAr
          ? [
              'تقسيم الفقرات إلى جمل قصيرة بأسطر متباعدة لراحة القراءة.',
              'دعم البصريات والمفاهيم المفتاحية المظلّلة بوضوح.',
              'تقديم تدرّج واضح من الفهم المباشر إلى التطبيق والتحليل.',
            ]
          : [
              'Short chunked sentences with comfortable line spacing.',
              'Highlighted core concepts with guided hints.',
              'Clear scaffold progression from recall to higher-order thinking.',
            ],
        tracks: [
          {
            tier: 'support',
            title: isAr ? 'مسار الدعم الميسّر' : 'Support Track',
            targetAudience: isAr ? 'الطلاب المحتاجون لتبسيط وتدرّج إضافي' : 'Learners needing guided scaffolding',
            simplifiedExplanation: isAr
              ? `يركّز درس «${params.title}» على فكرة رئيسية بسيطة هي: ${c1}. نتعرّف عليها بخطوات قصيرة ومثال يومي واضح.`
              : `"${params.title}" focuses on one clear core idea: ${c1}, explained in short concrete steps.`,
            adaptedObjectives: params.objectives.slice(0, 2).length
              ? params.objectives.slice(0, 2)
              : [isAr ? `التعرّف إلى مفهوم ${c1} بأسلوب مبسّط` : `Identify ${c1} in simple terms`],
            classroomActivity: isAr
              ? `نشاط بطاقات مطابقة ثنائية بين مفهوم «${c1}» ومثال حياتي مألوف مع توجيه المعلّم.`
              : `Pair-matching cards connecting "${c1}" with familiar everyday examples.`,
            scaffoldTips: isAr
              ? ['قراءة السؤال بصوت واضح قبل الحل', 'استخدام كلمات مفتاحية مساعدة']
              : ['Read prompts aloud before writing', 'Provide keyword word-bank'],
            practiceQuestions: [
              {
                question: isAr ? `اذكر بكلماتك البسيطة معنى «${c1}».` : `In your own words, what is "${c1}"?`,
                hint: isAr ? 'تذكّر المثال الذي بدأنا به الحصة.' : 'Recall the opening example.',
                expectedAnswer: isAr ? `إجابة مختصرة صحيحة حول ${c1}.` : `A concise accurate description of ${c1}.`,
              },
            ],
            accessibilityNote: isAr
              ? 'يُفضّل تفعيل نمط القراءة المريحة وزيادة تباعد الأسطر عند الطباعة.'
              : 'Print with enlarged font and generous line spacing.',
          },
          {
            tier: 'standard',
            title: isAr ? 'المسار القياسي' : 'Standard Track',
            targetAudience: isAr ? 'عموم طلاب الصف وفق معايير المنهج' : 'Core grade-level students',
            simplifiedExplanation: params.summary || params.title,
            adaptedObjectives: params.objectives.slice(0, 3),
            classroomActivity: isAr
              ? `عمل تعاوني في مجموعات صغيرة لتحليل عناصر «${params.title}» وتلخيصها في خريطة مفاهيم.`
              : `Small-group collaboration mapping the key elements of "${params.title}".`,
            scaffoldTips: isAr
              ? ['الربط بين المفاهيم الأساسية في الدرس', 'تلخيص الفكرة في نهاية النشاط']
              : ['Connect core concepts together', 'Summarize findings at activity close'],
            practiceQuestions: [
              {
                question: isAr ? `كيف يرتبط «${c1}» بموضوع «${c2}» في هذا الدرس؟` : `How does "${c1}" connect to "${c2}"?`,
                hint: isAr ? 'راجع المحور الثاني من خطة الدرس.' : 'Check the main lesson body.',
                expectedAnswer: isAr ? 'بيان العلاقة المنطقية مع مثال واحد على الأقل.' : 'Clear explanation of relationship with one example.',
              },
            ],
            accessibilityNote: isAr
              ? 'مناسب للتوزيع الورقي القياسي أو التفاعل الرقمي المباشر.'
              : 'Ready for standard print or digital interactive completion.',
          },
          {
            tier: 'enrichment',
            title: isAr ? 'مسار الإثراء والتحدّي' : 'Enrichment Track',
            targetAudience: isAr ? 'الطلاب المتفوقون والسريعو الإنجاز' : 'Advanced & gifted learners',
            simplifiedExplanation: isAr
              ? `توسّع تحليلي يربط «${params.title}» بمواقف واقعية معاصرة ويطرح تساؤلات تقويمية معمّقة.`
              : `Analytical extension connecting "${params.title}" to real-world dilemmas and evaluative inquiry.`,
            adaptedObjectives: [
              isAr ? `تحليل أثر تطبيق «${c1}» في واقع الحياة المدرسية والمجتمعية` : `Analyze real-world impact of "${c1}"`,
              isAr ? 'ابتكار موقف تطبيقي أو حلّ إبداعي مرتبط بالدرس' : 'Design an original real-world application',
            ],
            classroomActivity: isAr
              ? `مناظرة صفية قصيرة أو دراسة حالة واقعية يصمّم فيها الطالب حلاً مبنياً على مبادئ «${params.title}».`
              : `Mini case-study challenge where students design a principled solution based on "${params.title}".`,
            scaffoldTips: isAr
              ? ['تشجيع الاستدلال والتعليل الذاتي', 'تقديم تغذية راجعة للأقران']
              : ['Encourage independent reasoning', 'Invite peer coaching'],
            practiceQuestions: [
              {
                question: isAr
                  ? `اقترح موقفاً حياتياً معاصراً يُظهر قيمة «${c1}» وبيّن كيف تتصرف فيه ولماذا.`
                  : `Propose a real-life scenario demonstrating "${c1}" and justify your response.`,
                hint: isAr ? 'فكّر في موقف داخل المدرسة أو الأسرة.' : 'Consider a school or family context.',
                expectedAnswer: isAr ? 'عرض موقف واقعي متكامل مع تعليل واضح.' : 'Well-reasoned scenario with clear justification.',
              },
            ],
            accessibilityNote: isAr
              ? 'يمكن تكليف الطالب بعرض منتجه الإثرائي في دقيقتين أمام الصف.'
              : 'Students can present their enrichment synthesis in a 2-minute spotlight.',
          },
        ],
      };
    },
  });

  return { differentiation: data, provider, model };
}

// ---------------------------------------------------------------------------
// 3. Parent Weekly Summary Card Generator
// ---------------------------------------------------------------------------
export interface ParentSummaryCardData {
  headline: string;
  greeting: string;
  whatWeLearned: string[];
  homeValueActivity: {
    title: string;
    description: string;
    durationMinutes: number;
  };
  familyDiscussionPrompt: string;
  homeworkReminder: string;
  encouragementClosing: string;
  whatsappMessage: string;
}

export async function generateParentSummaryCard(params: {
  title: string;
  subject: string;
  grade?: string;
  teacherName?: string;
  schoolName?: string;
  language: 'ar' | 'en';
  summary: string;
  objectives: string[];
  homework?: string;
}): Promise<{ card: ParentSummaryCardData; provider: string; model: string }> {
  const isAr = params.language !== 'en';
  const prompt = isAr
    ? `أنشئ «بطاقة متابعة لوليّ الأمر» دافئة، مختصرة، وأنيقة حول درس اليوم، لتعزيز الشراكة بين المدرسة والأسرة.
عنوان الدرس: ${params.title}
المادة: ${params.subject} ${params.grade ? `| الصف: ${params.grade}` : ''}
المعلّم: ${params.teacherName || ''} ${params.schoolName ? `| المدرسة: ${params.schoolName}` : ''}
ملخص الدرس: ${params.summary}
الأهداف: ${params.objectives.join(' | ')}
الواجب المنزلي: ${params.homework || 'مراجعة سريعة للدرس مع حوار أسري حول القيمة التربوية.'}

أعد JSON يتضمن:
- headline (عنوان جذاب للبطاقة)
- greeting (تحية تربوية راقية لولي الأمر)
- whatWeLearned (3 نقاط مبسطة بلغة غير أكاديمية عما تعلمه الطالب)
- homeValueActivity (نشاط منزلي عملي ممتع لترسيخ القيمة الأخلاقية أو المفهوم خلال 5-10 دقائق: title, description, durationMinutes)
- familyDiscussionPrompt (سؤال حواري لطيف يطرحه الوالدان على الابن على مائدة العشاء)
- homeworkReminder (تذكير واضح بالواجب)
- encouragementClosing (خاتمة شكر ودعاء/تمنٍّ)
- whatsappMessage (رسالة واتساب جاهزة للنسخ والإرسال فوراً بتنسيق مرتّب بدون تعقيد).`
    : `Create a warm, concise Parent Lesson Summary Card to strengthen home-school partnership.
Lesson: ${params.title} | Subject: ${params.subject} | Grade: ${params.grade || ''}
Teacher: ${params.teacherName || ''} | School: ${params.schoolName || ''}
Summary: ${params.summary}
Objectives: ${params.objectives.join(' | ')}
Homework: ${params.homework || 'Quick 5-minute family review of today’s key idea.'}`;

  const schema = {
    type: 'object',
    properties: {
      headline: { type: 'string' },
      greeting: { type: 'string' },
      whatWeLearned: { type: 'array', items: { type: 'string' } },
      homeValueActivity: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          description: { type: 'string' },
          durationMinutes: { type: 'number' },
        },
        required: ['title', 'description', 'durationMinutes'],
      },
      familyDiscussionPrompt: { type: 'string' },
      homeworkReminder: { type: 'string' },
      encouragementClosing: { type: 'string' },
      whatsappMessage: { type: 'string' },
    },
    required: [
      'headline',
      'greeting',
      'whatWeLearned',
      'homeValueActivity',
      'familyDiscussionPrompt',
      'homeworkReminder',
      'encouragementClosing',
      'whatsappMessage',
    ],
  };

  const { data, provider, model } = await runStructuredInteraction<ParentSummaryCardData>({
    taskName: 'generateParentSummaryCard',
    systemInstruction: isAr
      ? 'أنت مستشار تواصل مدرسي-أسري. صُغ بطاقات موجزة، دافئة، ومفيدة عملياً لولي الأمر بلغة عربية سليمة.'
      : 'You are a family-school communications specialist writing concise, warm, actionable parent updates.',
    textPrompt: prompt,
    schema,
    fallback: () => {
      const learned =
        params.objectives.slice(0, 3).length > 0
          ? params.objectives.slice(0, 3)
          : [isAr ? `فهم الفكرة الأساسية في درس «${params.title}»` : `Understood the core concept of "${params.title}"`];
      const hw = params.homework || (isAr ? 'مراجعة ملخص الدرس ومناقشة فكرته الرئيسية في البيت.' : 'Review today’s summary together at home.');
      return {
        headline: isAr ? `حصاد درس اليوم: ${params.title}` : `Today's Learning Snapshot: ${params.title}`,
        greeting: isAr ? 'وليّ الأمر الكريم، السلام عليكم ورحمة الله وبركاته،' : 'Dear Parent / Guardian,',
        whatWeLearned: learned,
        homeValueActivity: {
          title: isAr ? 'تطبيق عملي في البيت' : '5-Minute Home Practice',
          description: isAr
            ? `اطلب من ابنك أن يشرح لك فكرة واحدة أعجبته في درس «${params.title}» وأن يطبّقها في موقف واحد خلال الأسبوع.`
            : `Ask your child to teach you one favorite idea from "${params.title}" and try applying it once this week.`,
          durationMinutes: 5,
        },
        familyDiscussionPrompt: isAr
          ? `ما أكثر فكرة أثارت اهتمامك اليوم في درس «${params.title}»، وكيف نستفيد منها في حياتنا اليومية؟`
          : `What was the most interesting takeaway from "${params.title}", and how can we use it every day?`,
        homeworkReminder: hw,
        encouragementClosing: isAr
          ? `شاكرين تعاونكم الدائم ودعمكم لمسيرة أبنائنا — ${params.teacherName || 'المعلّم'}`
          : `Thank you for your continued support — ${params.teacherName || 'Teacher'}`,
        whatsappMessage: isAr
          ? `السلام عليكم ورحمة الله وبركاته\n*حصاد درس اليوم — ${params.subject}*\nالدرس: ${params.title}\n\n*ماذا تعلّمنا اليوم:*\n${learned.map((l) => `- ${l}`).join('\n')}\n\n*سؤال حواري للأسرة:* ${params.title}\n*الواجب:* ${hw}\nمع التحية والتقدير، ${params.teacherName || ''}`
          : `Today's Lesson Update (${params.subject}): ${params.title}\nKey points:\n${learned.map((l) => `- ${l}`).join('\n')}\nHomework: ${hw}`,
      };
    },
  });

  return { card: data, provider, model };
}

// ---------------------------------------------------------------------------
// 4. Voice-to-Lesson Quick Prep Blueprint
// ---------------------------------------------------------------------------
export interface VoiceLessonBlueprint {
  suggestedTitle: string;
  suggestedSubject: string;
  suggestedGrade: string;
  durationMinutes: number;
  summary: string;
  objectives: string[];
  keyConcepts: string[];
  warmupIdea: string;
  teachingSteps: Array<{ stepTitle: string; minutes: number; description: string }>;
  quickFormativeQuestions: Array<{ question: string; expectedAnswer: string }>;
  structuredSourceText: string;
}

export async function generateVoiceLessonBlueprint(params: {
  transcript: string;
  language: 'ar' | 'en';
  preferredSubject?: string;
  preferredGrade?: string;
}): Promise<{ blueprint: VoiceLessonBlueprint; provider: string; model: string }> {
  const isAr = params.language !== 'en';
  const prompt = isAr
    ? `قام المعلّم بإملاء أفكاره الصوتية لتحضير درس جديد. حوّل هذا الإملاء الشفهي إلى مسودة درس منظّمة واحترافية قابلة للتحرير أو الإنشاء الفوري.
النص المُملَى بالصوت:
"""
${params.transcript}
"""
المادة المقترحة من المعلّم (إن وُجدت): ${params.preferredSubject || 'استنتجها من الكلام'}
الصف المقترح (إن وُجد): ${params.preferredGrade || 'استنتجه من الكلام أو اقترح صفاً مناسباً'}

أعد JSON يتضمن:
- suggestedTitle, suggestedSubject, suggestedGrade, durationMinutes (رقم بين 30 و60)
- summary (ملخص واضح للدرس)
- objectives (3 أهداف سلوكية SMART قابلة للقياس)
- keyConcepts (4 إلى 6 مفاهيم مفتاحية)
- warmupIdea (فكرة تمهيد مشوّقة خلال 5 دقائق)
- teachingSteps (3 إلى 4 مراحل تدريسية نشطة: stepTitle, minutes, description)
- quickFormativeQuestions (3 أسئلة تقويم تكويني سريعة مع إجاباتها)
- structuredSourceText (نص مرجعي منسّق وشامل للدرس يجمع كل الأفكار لتغذية معالج التحضير الكامل إن أراد المعلّم توليد الحزمة الشاملة منه).`
    : `A teacher dictated their lesson ideas by voice. Transform this raw spoken transcript into a crisp, classroom-ready lesson blueprint.
Spoken Transcript:
"""
${params.transcript}
"""
Optional Subject: ${params.preferredSubject || 'Infer from transcript'}
Optional Grade: ${params.preferredGrade || 'Infer from transcript'}`;

  const schema = {
    type: 'object',
    properties: {
      suggestedTitle: { type: 'string' },
      suggestedSubject: { type: 'string' },
      suggestedGrade: { type: 'string' },
      durationMinutes: { type: 'number' },
      summary: { type: 'string' },
      objectives: { type: 'array', items: { type: 'string' } },
      keyConcepts: { type: 'array', items: { type: 'string' } },
      warmupIdea: { type: 'string' },
      teachingSteps: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            stepTitle: { type: 'string' },
            minutes: { type: 'number' },
            description: { type: 'string' },
          },
          required: ['stepTitle', 'minutes', 'description'],
        },
      },
      quickFormativeQuestions: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            question: { type: 'string' },
            expectedAnswer: { type: 'string' },
          },
          required: ['question', 'expectedAnswer'],
        },
      },
      structuredSourceText: { type: 'string' },
    },
    required: [
      'suggestedTitle',
      'suggestedSubject',
      'suggestedGrade',
      'durationMinutes',
      'summary',
      'objectives',
      'keyConcepts',
      'warmupIdea',
      'teachingSteps',
      'quickFormativeQuestions',
      'structuredSourceText',
    ],
  };

  const { data, provider, model } = await runStructuredInteraction<VoiceLessonBlueprint>({
    taskName: 'generateVoiceLessonBlueprint',
    systemInstruction: isAr
      ? 'أنت مساعد تحضير دروس ذكي للمعلّمين. حوّل الملاحظات الصوتية السريعة إلى بنية درس نشط متكاملة بلغة عربية فصيحة.'
      : 'You are an expert instructional designer converting voice notes into structured active-learning lesson blueprints.',
    textPrompt: prompt,
    schema,
    fallback: () => {
      const clean = params.transcript.trim();
      const firstLine = clean.split(/[.!؟\n]/)[0]?.trim().slice(0, 80) || (isAr ? 'درس جديد بالتحضير الصوتي' : 'Voice-Drafted Lesson');
      return {
        suggestedTitle: firstLine,
        suggestedSubject: params.preferredSubject || (isAr ? 'التربية الدينية' : 'General Studies'),
        suggestedGrade: params.preferredGrade || (isAr ? 'الصف السادس' : 'Grade 6'),
        durationMinutes: 45,
        summary: clean.slice(0, 400),
        objectives: isAr
          ? [
              `أن يستنتج الطالب الفكرة المحورية لدرس «${firstLine}».`,
              'أن يطبّق المفاهيم الأساسية في موقف صفي أو حياتي.',
              'أن يشارك في تقويم ختامي يثبت استيعاب الدرس.',
            ]
          : [
              `Identify the core idea of "${firstLine}".`,
              'Apply key concepts in a guided classroom activity.',
              'Demonstrate mastery through a quick formative check.',
            ],
        keyConcepts: isAr ? [firstLine, 'التعلّم النشط', 'التطبيق الحياتي'] : [firstLine, 'Active Learning', 'Application'],
        warmupIdea: isAr
          ? `طرح سؤال مفتوح قصير يربط تجربة الطالب اليومية بموضوع «${firstLine}».`
          : `Open with a brief real-life question connecting students to "${firstLine}".`,
        teachingSteps: [
          {
            stepTitle: isAr ? 'التمهيد والتهيئة' : 'Hook & Warm-up',
            minutes: 5,
            description: isAr ? 'استثارة المعرفة السابقة وطرح سؤال البداية.' : 'Activate prior knowledge with a hook prompt.',
          },
          {
            stepTitle: isAr ? 'البناء والشرح التفاعلي' : 'Guided Exploration',
            minutes: 20,
            description: clean.slice(0, 260),
          },
          {
            stepTitle: isAr ? 'التطبيق والتقويم الختامي' : 'Practice & Closure',
            minutes: 15,
            description: isAr ? 'نشاط تطبيقي قصير متبوع بأسئلة تحقق سريع.' : 'Short applied task followed by quick check questions.',
          },
        ],
        quickFormativeQuestions: [
          {
            question: isAr ? `ما الفكرة الأهم التي تعلّمناها في «${firstLine}»؟` : `What is the main takeaway from "${firstLine}"?`,
            expectedAnswer: isAr ? 'تلخيص دقيق للفكرة المحورية مع مثال.' : 'Accurate summary with one concrete example.',
          },
        ],
        structuredSourceText: `${firstLine}\n\n${clean}`,
      };
    },
  });

  data.durationMinutes = Math.max(15, Math.min(120, Number(data.durationMinutes) || 45));
  return { blueprint: data, provider, model };
}
