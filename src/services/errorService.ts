import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db, FIRESTORE_UPGRADE_URL, isFirestoreQuotaError } from './firebase';
import { recordFirestoreQuotaHit } from './firestoreUsageTracker';
import type { AppLanguage } from '../types/lesson';

export type ErrorCategory =
  | 'ai_analysis'
  | 'ai_generation'
  | 'project_load'
  | 'project_save'
  | 'auth'
  | 'network'
  | 'quota'
  | 'permission'
  | 'export'
  | 'runtime';

export type ErrorSeverity = 'warning' | 'error' | 'critical';

export interface ActionableFeedback {
  category: ErrorCategory;
  severity: ErrorSeverity;
  code: string;
  titleAr: string;
  titleEn: string;
  messageAr: string;
  messageEn: string;
  stepsAr: string[];
  stepsEn: string[];
  retryable: boolean;
}

export interface TeacherErrorNotification {
  id: string;
  operation: string;
  timestamp: number;
  feedback: ActionableFeedback;
  projectId?: string;
  onRetry?: () => void | Promise<void>;
}

export interface ErrorTrackContext {
  operation: string;
  category?: ErrorCategory;
  projectId?: string;
  httpStatus?: number;
  notifyUser?: boolean;
  onRetry?: () => void | Promise<void>;
  meta?: Record<string, string | number | boolean | undefined>;
}

export interface TrackedErrorResult {
  id: string;
  suppressed: boolean;
  feedback: ActionableFeedback;
}

type ErrorListener = (notifications: TeacherErrorNotification[]) => void;

const MAX_ACTIVE_NOTIFICATIONS = 2;
const MAX_FIREBASE_LOGS_PER_SESSION = 15;
const DEDUPE_WINDOW_MS = 30_000;

let activeNotifications: TeacherErrorNotification[] = [];
const listeners = new Set<ErrorListener>();
const recentLogTimestamps = new Map<string, number>();
let sessionFirebaseLogCount = 0;
let firestoreInternalFailureDetected = false;
let firestoreQuotaExceededDetected = false;

function isFirestoreInternalAssertion(rawMessage: string): boolean {
  const lower = rawMessage.toLowerCase();
  return (
    lower.includes('internal assertion failed') ||
    (lower.includes('firestore') && (lower.includes('(id: ca9)') || lower.includes('(id: b815)')))
  );
}

function emitNotifications() {
  const snapshot = [...activeNotifications];
  listeners.forEach((listener) => {
    try {
      listener(snapshot);
    } catch {
      // Never allow a UI listener failure to break error tracking
    }
  });
}

function sanitizeIdFragment(raw: string, maxLen = 120): string {
  const cleaned = (raw || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, maxLen);
  return cleaned || `err_${Date.now()}`;
}

function sanitizeDiagnosticText(raw: string, maxLen = 300): string {
  if (!raw) return 'Unknown error';
  return raw
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [redacted]')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]')
    .replace(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}/g, '[token]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function getSafeCurrentRoute(): string {
  if (typeof window === 'undefined') return '/';
  const rawHash = (window.location.hash || '').split('?')[0];
  const rawPath = (window.location.pathname || '/').split('?')[0];
  const combined = rawHash || rawPath || '/';
  return sanitizeDiagnosticText(combined, 120);
}

interface ParsedRawError {
  rawMessage: string;
  firebaseCode?: string;
  httpStatus?: number;
  firestoreOp?: string;
  firestorePath?: string;
}

function parseRawError(error: unknown, explicitStatus?: number): ParsedRawError {
  let rawMessage = '';
  let firebaseCode: string | undefined;
  let httpStatus = explicitStatus;
  let firestoreOp: string | undefined;
  let firestorePath: string | undefined;

  if (error instanceof Error) {
    rawMessage = error.message || error.name || '';
    const errWithCode = error as Error & { code?: unknown; status?: unknown };
    if (typeof errWithCode.code === 'string') firebaseCode = errWithCode.code;
    if (!httpStatus && typeof errWithCode.status === 'number') httpStatus = errWithCode.status;
  } else if (typeof error === 'string') {
    rawMessage = error;
  } else if (typeof error === 'object' && error !== null) {
    const obj = error as Record<string, unknown>;
    if (typeof obj.message === 'string') rawMessage = obj.message;
    else if (typeof obj.error === 'string') rawMessage = obj.error;
    if (typeof obj.code === 'string') firebaseCode = obj.code;
    if (!httpStatus && typeof obj.status === 'number') httpStatus = obj.status;
  }

  // Unwrap JSON-serialized FirestoreErrorInfo emitted by handleFirestoreError()
  if (rawMessage.startsWith('{') && rawMessage.includes('"operationType"')) {
    try {
      const parsed = JSON.parse(rawMessage) as {
        error?: unknown;
        operationType?: unknown;
        path?: unknown;
      };
      if (typeof parsed.error === 'string') rawMessage = parsed.error;
      if (typeof parsed.operationType === 'string') firestoreOp = parsed.operationType;
      if (typeof parsed.path === 'string') firestorePath = parsed.path;
    } catch {
      // Keep original string if not valid JSON
    }
  }

  // Extract inline HTTP status if embedded in message
  if (!httpStatus) {
    const statusMatch = rawMessage.match(/\b(401|403|404|408|413|429|500|502|503|504)\b/);
    if (statusMatch) {
      httpStatus = Number(statusMatch[1]);
    }
  }

  return { rawMessage, firebaseCode, httpStatus, firestoreOp, firestorePath };
}

/**
 * Detects intentional user cancellations or noisy browser-extension/HMR errors that should not alarm the teacher.
 */
export function isIgnorableError(error: unknown): boolean {
  const { rawMessage } = parseRawError(error);
  const lower = rawMessage.toLowerCase();
  if (!lower) return false;
  return (
    rawMessage.includes('تم إلغاء العملية بناءً على طلبك') ||
    lower.includes('resizeobserver loop') ||
    lower.includes('websocket closed') ||
    lower.includes('hmr') ||
    lower.includes('chrome-extension://') ||
    lower.includes('moz-extension://') ||
    lower.includes('script error.')
  );
}

/**
 * Maps any technical error (AI API, Firestore, network, auth, runtime) into clean bilingual
 * teacher-friendly guidance with concrete recovery steps.
 */
export function classifyError(error: unknown, context: ErrorTrackContext): ActionableFeedback {
  const parsed = parseRawError(error, context.httpStatus);
  const lower = `${parsed.rawMessage} ${parsed.firebaseCode || ''}`.toLowerCase();
  const opLower = context.operation.toLowerCase();
  const isAiContext =
    context.category === 'ai_analysis' ||
    context.category === 'ai_generation' ||
    opLower.startsWith('ai:');
  const isProjectLoad =
    context.category === 'project_load' ||
    opLower.includes('project:load') ||
    opLower.includes('shared');
  const isProjectSave =
    context.category === 'project_save' ||
    opLower.includes('project:save') ||
    opLower.includes('project:create') ||
    opLower.includes('project:update');
  const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;

  // 0. AI Upstream High Demand / Temporary 503 Busy (do NOT misclassify as browser Wi-Fi disconnect)
  if (
    isAiContext &&
    !isOffline &&
    (parsed.httpStatus === 503 ||
      lower.includes('high demand') ||
      parsed.rawMessage.includes('ضغطًا مرتفعًا'))
  ) {
    return {
      category: context.category || 'ai_generation',
      severity: 'warning',
      code: 'AI_SERVICE_BUSY',
      titleAr: 'خوادم الذكاء الاصطناعي مزدحمة مؤقتًا',
      titleEn: 'AI servers are temporarily busy',
      messageAr:
        'اتصالك بالإنترنت سليم، لكن خوادم الذكاء الاصطناعي تشهد ضغطًا مؤقتًا حاليًا. تبقى ملفاتك وبياناتك محفوظة في الصفحة.',
      messageEn:
        'Your internet connection is fine, but the AI service is experiencing a brief demand spike. Your inputs remain saved.',
      stepsAr: [
        'انتظر بضع ثوانٍ ثم اضغط على «إعادة المحاولة الآن» دون إعادة رفع الملف.',
        'إذا كان ملف PDF طويلًا، جرّب تحليل صفحات الدرس الأساسية أولاً.',
      ],
      stepsEn: [
        'Wait a few seconds and click Retry without re-uploading your file.',
        'For long PDFs, try uploading only the core lesson pages first.',
      ],
      retryable: true,
    };
  }

  // 1. Offline / Network loss
  if (
    isOffline ||
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('load failed') ||
    lower.includes('network request failed') ||
    lower.includes('err_connection') ||
    lower.includes('client is offline') ||
    (lower.includes('unavailable') && !isAiContext) ||
    parsed.rawMessage.includes('لا يوجد اتصال') ||
    parsed.rawMessage.includes('تعذر الاتصال بالخادم') ||
    parsed.rawMessage.includes('انقطع الاتصال')
  ) {
    return {
      category: 'network',
      severity: 'warning',
      code: isOffline ? 'OFFLINE' : 'NETWORK_UNREACHABLE',
      titleAr: isAiContext
        ? 'انقطع الاتصال أثناء تشغيل الذكاء الاصطناعي'
        : isProjectLoad
          ? 'تعذر تحميل الدروس لعدم استقرار الاتصال'
          : 'مشكلة في الاتصال بالإنترنت',
      titleEn: isAiContext
        ? 'Connection interrupted during AI generation'
        : isProjectLoad
          ? 'Could not load lessons due to connection issue'
          : 'Network connection interrupted',
      messageAr: isAiContext
        ? 'لم يتمكن المتصفح من إكمال الاتصال بالخادم. تبقى بياناتك ونتائج التحليل محفوظة في الصفحة.'
        : 'تعذر الوصول إلى السحابة مؤقتًا. سيتم استعادة المزامنة فور عودة الاتصال.',
      messageEn: isAiContext
        ? 'Your browser lost connection to the server. Your lesson inputs remain safe on this page.'
        : 'Could not reach cloud storage temporarily. Sync will resume once your connection stabilizes.',
      stepsAr: isAiContext
        ? [
            'تأكد من ثبات شبكة الواي فاي أو بيانات الهاتف.',
            'أبقِ الصفحة مفتوحة واضغط على «إعادة المحاولة» دون إعادة رفع الملف.',
            'إذا كنت ترفع صورة كبيرة، جرّب صورة أوضح وأصغر حجمًا.',
          ]
        : [
            'تحقق من اتصال الإنترنت ثم أعد المحاولة.',
            'يمكنك استعراض الدروس المحفوظة محليًا حتى يعود الاتصال.',
          ],
      stepsEn: isAiContext
        ? [
            'Check that your Wi-Fi or mobile data connection is stable.',
            'Keep this page open and retry without re-entering your lesson details.',
            'If uploading textbook photos, try a clearer or smaller image.',
          ]
        : [
            'Check your internet connection and retry.',
            'Previously cached lessons remain viewable offline until you reconnect.',
          ],
      retryable: true,
    };
  }

  // 2. Payload too large (413)
  if (parsed.httpStatus === 413 || lower.includes('too large') || parsed.rawMessage.includes('حجم الملفات')) {
    return {
      category: context.category || 'ai_analysis',
      severity: 'warning',
      code: 'PAYLOAD_TOO_LARGE',
      titleAr: 'حجم الملفات المرفوعة كبير جدًا',
      titleEn: 'Uploaded files are too large',
      messageAr: 'تجاوز حجم الصور أو ملف PDF الحد المسموح به للمعالجة السريعة.',
      messageEn: 'The attached images or PDF exceed the size limit for fast processing.',
      stepsAr: [
        'ارفع صفحة إلى 3 صفحات فقط من الدرس في المرة الواحدة.',
        'التقط صورة أوضح للدرس بدون هوامش زائدة أو قلّل حجم ملف PDF.',
        'يمكنك أيضًا لصق نص الدرس مباشرة في خانة «ملاحظات إضافية».',
      ],
      stepsEn: [
        'Upload 1 to 3 textbook pages at a time.',
        'Crop extra margins or reduce the PDF file size before retrying.',
        'Alternatively, paste the lesson text directly into the notes box.',
      ],
      retryable: true,
    };
  }

  // 3. Timeout / Gateway drop (502, 504, AbortError)
  if (
    parsed.httpStatus === 408 ||
    parsed.httpStatus === 502 ||
    parsed.httpStatus === 504 ||
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('aborterror') ||
    parsed.rawMessage.includes('استغرق')
  ) {
    return {
      category: context.category || (isAiContext ? 'ai_generation' : 'network'),
      severity: 'warning',
      code: isAiContext ? 'AI_TIMEOUT' : 'REQUEST_TIMEOUT',
      titleAr:
        context.category === 'ai_analysis' || opLower.includes('analyze')
          ? 'استغرق تحليل صفحة الدرس وقتًا أطول من المعتاد'
          : 'استغرق التوليد الذكي وقتًا أطول من المعتاد',
      titleEn:
        context.category === 'ai_analysis' || opLower.includes('analyze')
          ? 'Lesson analysis took longer than expected'
          : 'AI generation took longer than expected',
      messageAr:
        'تأخر استلام الرد من خادم الذكاء الاصطناعي بسبب ازدحام مؤقت أو كثافة محتوى الصفحة.',
      messageEn:
        'The AI service took too long to respond due to temporary demand or dense page content.',
      stepsAr:
        context.category === 'ai_analysis' || opLower.includes('analyze')
          ? [
              'اضغط «إعادة المحاولة» — غالبًا تنجح المحاولة الثانية فورًا.',
              'ارفع صورة واحدة واضحة لصفحة الدرس بدلًا من عدة صفحات معًا.',
              'أضف عنوان الدرس أو بضع كلمات في خانة الملاحظات لتسريع التحليل.',
            ]
          : [
              'اضغط «إعادة المحاولة» للمتابعة مباشرة دون إعادة رفع الملف.',
              'إذا تكرر التأخير، جرّب تقليل عدد الشرائح أو الأسئلة قليلًا.',
            ],
      stepsEn:
        context.category === 'ai_analysis' || opLower.includes('analyze')
          ? [
              'Click Retry — a second attempt usually completes immediately.',
              'Upload a single clear textbook page instead of multiple heavy files.',
              'Add the lesson title or short notes to speed up extraction.',
            ]
          : [
              'Retry directly — your extracted lesson analysis is preserved.',
              'If it repeats, try requesting slightly fewer slides or questions.',
            ],
      retryable: true,
    };
  }

  // 4a. Per-Teacher Daily Fair-Use Quota Exceeded (429 from server daily quota guard)
  if (
    parsed.rawMessage.includes('بلغت حصتك اليومية') ||
    lower.includes('daily_teacher_quota_exceeded')
  ) {
    return {
      category: 'quota',
      severity: 'warning',
      code: 'DAILY_TEACHER_QUOTA_EXCEEDED',
      titleAr: 'اكتملت حصتك اليومية المجانية من الذكاء الاصطناعي',
      titleEn: 'Daily free AI allowance reached',
      messageAr:
        parsed.rawMessage ||
        'بلغت الحد اليومي المخصص لحسابك من عمليات الذكاء الاصطناعي اليوم؛ سيتجدد رصيدك تلقائيًا عند منتصف الليل.',
      messageEn:
        'You have reached your daily fair-use AI allowance for today. Your quota resets automatically at midnight UTC.',
      stepsAr: [
        'يمكنك مواصلة تعديل وتصدير جميع دروسك المحفوظة بصيغ Word وPowerPoint وPDF بحرية كاملة.',
        'يتجدد رصيدك اليومي تلقائيًا كل يوم عند منتصف الليل بتوقيت UTC.',
      ],
      stepsEn: [
        'You can continue editing and exporting all your saved lessons (Word, PowerPoint, PDF) freely.',
        'Your daily AI quota resets automatically every day at 00:00 UTC.',
      ],
      retryable: false,
    };
  }

  // 4b. Firestore Free-Tier Daily Quota Exceeded (separate from AI rate limit)
  if (
    !isAiContext &&
    (Boolean(parsed.firestoreOp) ||
      lower.includes('firestore.googleapis.com') ||
      lower.includes('free daily read units') ||
      lower.includes('free daily write units') ||
      lower.includes('free tier database')) &&
    (lower.includes('quota limit exceeded') ||
      lower.includes('quota exceeded') ||
      lower.includes('resource-exhausted'))
  ) {
    return {
      category: 'quota',
      severity: 'warning',
      code: 'FIRESTORE_DAILY_QUOTA_EXCEEDED',
      titleAr: 'تم الوصول إلى الحد اليومي المجاني لقاعدة البيانات (Firestore)',
      titleEn: 'Firestore free daily database quota reached',
      messageAr:
        'استُنفدت حصة القراءة/الكتابة اليومية المجانية لقاعدة البيانات اليوم؛ تتجدد الحصة تلقائيًا عند منتصف الليل بتوقيت المحيط الهادئ (Pacific)، وتبقى دروسك المحفوظة محليًا آمنة.',
      messageEn:
        'The free-tier daily read/write quota for Firestore has been reached for today. It resets automatically at midnight Pacific time, and your locally cached lessons remain safe.',
      stepsAr: [
        'يمكنك مواصلة استعراض وتصدير الدروس المخزّنة محليًا، وستعود المزامنة السحابية تلقائيًا عند تجدد الحصة اليومية (منتصف الليل بتوقيت Pacific).',
        `لرفع الحد اليومي فورًا، يمكن لمدير المشروع ترقية قاعدة البيانات من لوحة Firebase: ${FIRESTORE_UPGRADE_URL}`,
      ],
      stepsEn: [
        'Locally cached lessons remain accessible, and cloud sync will resume automatically when the daily quota resets at midnight Pacific.',
        `To lift the free-tier daily cap immediately, the project owner can upgrade the database in Firebase Console: ${FIRESTORE_UPGRADE_URL}`,
      ],
      retryable: false,
    };
  }

  // 4. AI Quota / Rate Limit / High Demand (429, 503)
  if (
    parsed.httpStatus === 429 ||
    parsed.httpStatus === 503 ||
    lower.includes('quota') ||
    lower.includes('rate limit') ||
    lower.includes('resource_exhausted') ||
    lower.includes('high demand') ||
    parsed.rawMessage.includes('مشغول مؤقتًا') ||
    parsed.rawMessage.includes('الحد اليومي')
  ) {
    return {
      category: 'quota',
      severity: 'warning',
      code: parsed.httpStatus === 429 || lower.includes('quota') ? 'AI_QUOTA_LIMIT' : 'AI_HIGH_DEMAND',
      titleAr: 'خدمة الذكاء الاصطناعي مزدحمة مؤقتًا',
      titleEn: 'AI service is temporarily busy',
      messageAr:
        'تشهد خدمة الذكاء الاصطناعي ضغطًا مرتفعًا أو تم الوصول إلى الحد السريع للطلبات.',
      messageEn:
        'The AI service is currently experiencing high demand or a temporary rate limit.',
      stepsAr: [
        'انتظر من 20 إلى 40 ثانية ثم اضغط على «إعادة المحاولة».',
        'تجنب الضغط المتكرر السريع على زر التوليد أثناء المعالجة.',
        'مشاريعك المحفوظة وتعديلاتك اليدوية متاحة للعمل عليها في أي وقت.',
      ],
      stepsEn: [
        'Wait 20 to 40 seconds and then try again.',
        'Avoid clicking the Generate button repeatedly while a request is running.',
        'All saved lessons and manual editing tools remain fully available.',
      ],
      retryable: true,
    };
  }

  // 5. Authentication / Session Expired (401)
  if (
    parsed.httpStatus === 401 ||
    lower.includes('unauthenticated') ||
    lower.includes('auth_token_timeout') ||
    lower.includes('id-token-expired') ||
    parsed.rawMessage.includes('تسجيل الدخول') ||
    parsed.rawMessage.includes('جلسة الدخول') ||
    parsed.rawMessage.includes('تجديد جلسة')
  ) {
    return {
      category: 'auth',
      severity: 'error',
      code: 'AUTH_SESSION_EXPIRED',
      titleAr: 'يلزم تحديث جلسة تسجيل الدخول',
      titleEn: 'Your teacher session needs to be refreshed',
      messageAr: 'انتهت صلاحية جلسة الأمان أو لم يتم التحقق من الحساب بعد.',
      messageEn: 'Your security session expired or your teacher account needs to sign in again.',
      stepsAr: [
        'أعد تحميل الصفحة أو سجّل الخروج ثم سجّل الدخول مجددًا بحساب المعلم.',
        'تأكد من تفعيل بريدك الإلكتروني إذا كنت قد أنشأت الحساب للتو.',
      ],
      stepsEn: [
        'Reload the page, or sign out and sign back in with your teacher account.',
        'Confirm your email address is verified if you recently registered.',
      ],
      retryable: false,
    };
  }

  // 6. Firestore Permissions / Access Denied (403 / permission-denied)
  if (
    parsed.httpStatus === 403 ||
    lower.includes('permission-denied') ||
    lower.includes('missing or insufficient permissions') ||
    lower.includes('insufficient permissions')
  ) {
    return {
      category: 'permission',
      severity: 'error',
      code: isProjectLoad ? 'PROJECT_LOAD_PERMISSION' : 'FIRESTORE_PERMISSION_DENIED',
      titleAr: isProjectLoad
        ? 'تعذر فتح المشروع لعدم تطابق الصلاحيات'
        : 'لا تملك صلاحية لإتمام هذه العملية',
      titleEn: isProjectLoad
        ? 'Unable to load project due to permissions'
        : 'Permission required for this action',
      messageAr: isProjectLoad
        ? 'قد يكون هذا الدرس خاصًا بحساب آخر، أو تم إيقاف رابط مشاركته، أو لم يتم تفعيل البريد الإلكتروني.'
        : 'رفضت قاعدة البيانات العملية لحماية بيانات المعلمين. تحقق من الحساب النشط.',
      messageEn: isProjectLoad
        ? 'This lesson may belong to another account, its share link may have been disabled, or your email is not verified.'
        : 'Cloud storage blocked this request to protect teacher data. Please verify your active account.',
      stepsAr: [
        'تأكد من تسجيل الدخول بنفس حساب المعلم الذي أنشأ الدرس.',
        'تحقق من تفعيل بريدك الإلكتروني ثم أعد تحميل الصفحة.',
        'إذا كان هذا رابطًا مشتركًا، اطلب من المعلم إعادة تفعيل رابط المشاركة.',
      ],
      stepsEn: [
        'Make sure you are signed in with the teacher account that owns this lesson.',
        'Verify your email address if prompted, then reload the workspace.',
        'For a shared link, ask the teacher to confirm sharing is still enabled.',
      ],
      retryable: false,
    };
  }

  // 7. Project loading failures
  if (isProjectLoad) {
    return {
      category: 'project_load',
      severity: 'error',
      code: 'PROJECT_LOAD_FAILED',
      titleAr: 'تعذر تحميل مشروع الدرس',
      titleEn: 'Failed to load lesson project',
      messageAr:
        'واجهت المنصة مشكلة أثناء جلب بيانات الدرس من السحابة. لم تُفقد أي بيانات محفوظة.',
      messageEn:
        'The platform encountered an issue loading this lesson from cloud storage. Your saved data is intact.',
      stepsAr: [
        'اضغط «إعادة المحاولة» أو استخدم زر المزامنة السحابية في لوحة التحكم.',
        'تحقق من اتصال الإنترنت وأعد فتح المشروع من مكتبة الدروس.',
      ],
      stepsEn: [
        'Click Retry or use the Cloud Sync button in your dashboard.',
        'Check your internet connection and reopen the lesson from your library.',
      ],
      retryable: true,
    };
  }

  // 8. Project saving failures
  if (isProjectSave) {
    return {
      category: 'project_save',
      severity: 'error',
      code: 'PROJECT_SAVE_FAILED',
      titleAr: 'تعذر حفظ التعديلات في السحابة',
      titleEn: 'Could not save changes to the cloud',
      messageAr:
        'تعديلاتك ما زالت مفتوحة في هذه الصفحة، لكن لم تكتمل عملية الحفظ السحابي بعد.',
      messageEn:
        'Your edits are still open in this tab, but cloud saving did not complete.',
      stepsAr: [
        'تحقق من اتصالك بالإنترنت ثم اضغط زر الحفظ مرة أخرى.',
        'تأكد من أن بريدك الإلكتروني مفعّل للحفظ السحابي.',
        'يمكنك تصدير الدرس كملف Word أو HTML كنسخة احتياطية فورية.',
      ],
      stepsEn: [
        'Verify your internet connection and click Save again.',
        'Confirm your account email is verified for cloud saving.',
        'You can also export Word or HTML right away as a local backup.',
      ],
      retryable: true,
    };
  }

  // 9. Export failures
  if (context.category === 'export' || opLower.startsWith('export:')) {
    return {
      category: 'export',
      severity: 'warning',
      code: 'EXPORT_FAILED',
      titleAr: 'تعذر إنشاء ملف التصدير',
      titleEn: 'Could not generate export file',
      messageAr: 'حدث خلل مؤقت أثناء تجهيز ملف PowerPoint أو Word للتحميل.',
      messageEn: 'A temporary issue occurred while preparing your PowerPoint or Word download.',
      stepsAr: [
        'اضغط «إعادة المحاولة» لتجربة إنشاء الملف مجددًا.',
        'يمكنك تصدير الدرس كملف HTML تفاعلي فورًا دون الحاجة للخادم.',
      ],
      stepsEn: [
        'Click Retry to generate the export file again.',
        'You can also download the standalone interactive HTML package immediately.',
      ],
      retryable: true,
    };
  }

  // 10. AI Analysis / AI Generation specific fallback
  if (isAiContext) {
    const isAnalysis = context.category === 'ai_analysis' || opLower.includes('analyze');
    const cleanServerHint =
      parsed.rawMessage && /[\u0600-\u06FF]/.test(parsed.rawMessage) && parsed.rawMessage.length <= 200
        ? parsed.rawMessage
        : '';
    return {
      category: isAnalysis ? 'ai_analysis' : 'ai_generation',
      severity: 'error',
      code: isAnalysis ? 'AI_ANALYSIS_FAILED' : 'AI_GENERATION_FAILED',
      titleAr: isAnalysis
        ? 'تعذر تحليل ملف الدرس بالذكاء الاصطناعي'
        : 'تعذر إكمال التوليد بالذكاء الاصطناعي',
      titleEn: isAnalysis
        ? 'AI could not analyze the lesson file'
        : 'AI generation could not be completed',
      messageAr:
        cleanServerHint ||
        (isAnalysis
          ? 'لم يتمكن النظام من قراءة محتوى الملف المرفوع بشكل كافٍ لبناء الدرس.'
          : 'حدث خلل مؤقت أثناء بناء محتوى الدرس بالذكاء الاصطناعي.'),
      messageEn: isAnalysis
        ? 'The AI could not extract enough clear lesson content from the uploaded file.'
        : 'A temporary error interrupted AI content generation.',
      stepsAr: isAnalysis
        ? [
            'تأكد من وضوح صورة صفحة الكتاب وإضاءتها الجيدة.',
            'أضف عنوان الدرس أو ملخصًا قصيرًا في خانة الملاحظات ثم أعد المحاولة.',
            'جرّب رفع ملف PDF أو صورة بصيغة JPG/PNG بحجم أقل من 5 ميغابايت.',
          ]
        : [
            'اضغط «إعادة المحاولة» — معظم أخطاء التوليد تكون مؤقتة.',
            'إذا كنت تعيد توليد عنصر محدد، جرّب تبسيط التعليمات المطلوبة.',
            'يمكنك تعديل أي جزء من الدرس يدويًا في أي وقت.',
          ],
      stepsEn: isAnalysis
        ? [
            'Ensure the textbook photo is sharp, upright, and well-lit.',
            'Add the lesson title or a short summary in the notes box and retry.',
            'Try uploading a clear JPG/PNG or PDF file under 5 MB.',
          ]
        : [
            'Click Retry — most AI generation errors are transient.',
            'If regenerating a single item, try shortening your custom instruction.',
            'You can always edit lesson sections manually inside the workspace.',
          ],
      retryable: true,
    };
  }

  // 11. Generic runtime fallback
  return {
    category: context.category || 'runtime',
    severity: 'error',
    code: 'UNEXPECTED_RUNTIME_ERROR',
    titleAr: 'حدث خلل غير متوقع أثناء التشغيل',
    titleEn: 'An unexpected error occurred',
    messageAr: 'تعذر إكمال الإجراء المطلوب. بيانات دروسك المحفوظة آمنة في السحابة.',
    messageEn: 'The requested action could not be completed. Your saved lessons remain safe in the cloud.',
    stepsAr: [
      'أعد المحاولة أو حدّث الصفحة لاستعادة الحالة الطبيعية.',
      'إذا استمرت المشكلة، أعد تسجيل الدخول وتحقق من اتصالك بالإنترنت.',
    ],
    stepsEn: [
      'Retry the action or reload the page to restore normal operation.',
      'If the issue persists, sign in again and verify your internet connection.',
    ],
    retryable: true,
  };
}

function shouldPersistToFirebase(signature: string): boolean {
  if (firestoreInternalFailureDetected || firestoreQuotaExceededDetected) return false;
  if (sessionFirebaseLogCount >= MAX_FIREBASE_LOGS_PER_SESSION) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  const user = auth.currentUser;
  if (!user || !user.uid || !user.emailVerified) return false;

  const now = Date.now();
  const prev = recentLogTimestamps.get(signature);
  if (prev && now - prev < DEDUPE_WINDOW_MS) {
    return false;
  }
  recentLogTimestamps.set(signature, now);
  return true;
}

async function persistErrorLogToFirebase(params: {
  id: string;
  operation: string;
  feedback: ActionableFeedback;
  sanitizedMessage: string;
  projectId?: string;
  httpStatus?: number;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.uid || !user.emailVerified) return;

  const safeUid = sanitizeIdFragment(user.uid, 128);
  const safeLogId = sanitizeIdFragment(params.id, 128);
  const safeOperation = sanitizeDiagnosticText(params.operation, 80);
  const safeCode = sanitizeDiagnosticText(params.feedback.code, 64);
  const safeRoute = getSafeCurrentRoute();

  const payload: Record<string, unknown> = {
    id: safeLogId,
    ownerId: safeUid,
    category: params.feedback.category,
    severity: params.feedback.severity,
    operation: safeOperation,
    code: safeCode,
    message: sanitizeDiagnosticText(params.sanitizedMessage, 300),
    route: safeRoute,
    retryable: Boolean(params.feedback.retryable),
    createdAt: serverTimestamp(),
  };

  if (params.projectId) {
    const safeProjectId = sanitizeIdFragment(params.projectId, 128);
    if (safeProjectId) payload.projectId = safeProjectId;
  }
  if (
    typeof params.httpStatus === 'number' &&
    Number.isInteger(params.httpStatus) &&
    params.httpStatus >= 100 &&
    params.httpStatus <= 599
  ) {
    payload.httpStatus = params.httpStatus;
  }

  sessionFirebaseLogCount += 1;
  try {
    await setDoc(doc(db, 'users', safeUid, 'errorLogs', safeLogId), payload);
  } catch (writeErr) {
    // Fallback strictly to console; never throw or trigger recursive error tracking
    console.warn('[SmartTeacher ErrorTracker] Cloud log skipped:', writeErr);
  }
}

/**
 * Primary global error tracking entry point.
 * Classifies the error, logs structured diagnostics to console and Firebase (when signed in & verified),
 * and optionally publishes actionable teacher-friendly feedback to the UI banner.
 */
export function trackError(error: unknown, context: ErrorTrackContext): TrackedErrorResult {
  const id = `err_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  if (isIgnorableError(error)) {
    return {
      id,
      suppressed: true,
      feedback: classifyError(error, context),
    };
  }

  const parsed = parseRawError(error, context.httpStatus);
  const feedback = classifyError(error, context);
  const sanitizedMessage = sanitizeDiagnosticText(parsed.rawMessage || feedback.messageEn, 300);

  if (isFirestoreQuotaError(error) || feedback.code === 'FIRESTORE_DAILY_QUOTA_EXCEEDED') {
    firestoreQuotaExceededDetected = true;
    recordFirestoreQuotaHit();
  }

  if (isFirestoreInternalAssertion(parsed.rawMessage)) {
    if (firestoreInternalFailureDetected) {
      return { id, suppressed: true, feedback };
    }
    firestoreInternalFailureDetected = true;
  }

  // 1. Always log structured diagnostics to the browser console
  const consolePayload = {
    id,
    operation: context.operation,
    category: feedback.category,
    severity: feedback.severity,
    code: feedback.code,
    httpStatus: parsed.httpStatus,
    firebaseCode: parsed.firebaseCode,
    projectId: context.projectId,
    route: getSafeCurrentRoute(),
    message: sanitizedMessage,
    meta: context.meta,
  };
  if (feedback.severity === 'warning') {
    console.warn('[SmartTeacher ErrorTracker]', consolePayload);
  } else {
    console.error('[SmartTeacher ErrorTracker]', consolePayload, error);
  }

  // 2. Asynchronously log non-PII diagnostic record to Firebase when authenticated & online
  const signature = `${context.operation}:${feedback.category}:${feedback.code}`;
  if (shouldPersistToFirebase(signature)) {
    void persistErrorLogToFirebase({
      id,
      operation: context.operation,
      feedback,
      sanitizedMessage,
      projectId: context.projectId,
      httpStatus: parsed.httpStatus,
    });
  }

  // 3. Publish actionable feedback for the teacher UI unless explicitly muted
  if (context.notifyUser !== false) {
    const notification: TeacherErrorNotification = {
      id,
      operation: context.operation,
      timestamp: Date.now(),
      feedback,
      projectId: context.projectId,
      onRetry: context.onRetry,
    };
    const deduped = activeNotifications.filter(
      (n) => !(n.operation === notification.operation && n.feedback.code === notification.feedback.code)
    );
    activeNotifications = [notification, ...deduped].slice(0, MAX_ACTIVE_NOTIFICATIONS);
    emitNotifications();
  }

  return { id, suppressed: false, feedback };
}

export function trackAiGenerationFailure(
  operation: string,
  error: unknown,
  options?: {
    category?: 'ai_analysis' | 'ai_generation';
    projectId?: string;
    httpStatus?: number;
    notifyUser?: boolean;
    onRetry?: () => void | Promise<void>;
    meta?: Record<string, string | number | boolean | undefined>;
  }
): TrackedErrorResult {
  const inferredCategory: 'ai_analysis' | 'ai_generation' =
    options?.category || (operation.toLowerCase().includes('analyze') ? 'ai_analysis' : 'ai_generation');
  return trackError(error, {
    operation: operation.startsWith('ai:') ? operation : `ai:${operation}`,
    category: inferredCategory,
    projectId: options?.projectId,
    httpStatus: options?.httpStatus,
    notifyUser: options?.notifyUser ?? true,
    onRetry: options?.onRetry,
    meta: options?.meta,
  });
}

export function trackProjectLoadFailure(
  operation: string,
  error: unknown,
  options?: {
    projectId?: string;
    notifyUser?: boolean;
    onRetry?: () => void | Promise<void>;
    meta?: Record<string, string | number | boolean | undefined>;
  }
): TrackedErrorResult {
  return trackError(error, {
    operation: operation.startsWith('project:') ? operation : `project:${operation}`,
    category: 'project_load',
    projectId: options?.projectId,
    notifyUser: options?.notifyUser ?? true,
    onRetry: options?.onRetry,
    meta: options?.meta,
  });
}

export function trackProjectSaveFailure(
  operation: string,
  error: unknown,
  options?: {
    projectId?: string;
    notifyUser?: boolean;
    onRetry?: () => void | Promise<void>;
  }
): TrackedErrorResult {
  return trackError(error, {
    operation: operation.startsWith('project:') ? operation : `project:${operation}`,
    category: 'project_save',
    projectId: options?.projectId,
    notifyUser: options?.notifyUser ?? true,
    onRetry: options?.onRetry,
  });
}

export function getActionableErrorMessage(
  error: unknown,
  context: ErrorTrackContext,
  lang: AppLanguage = 'ar'
): { title: string; message: string; steps: string[]; retryable: boolean } {
  const fb = classifyError(error, context);
  const isAr = lang === 'ar';
  return {
    title: isAr ? fb.titleAr : fb.titleEn,
    message: isAr ? fb.messageAr : fb.messageEn,
    steps: isAr ? fb.stepsAr : fb.stepsEn,
    retryable: fb.retryable,
  };
}

export function subscribeTeacherErrors(listener: ErrorListener): () => void {
  listeners.add(listener);
  listener([...activeNotifications]);
  return () => {
    listeners.delete(listener);
  };
}

export function dismissTeacherError(id: string): void {
  const next = activeNotifications.filter((n) => n.id !== id);
  if (next.length !== activeNotifications.length) {
    activeNotifications = next;
    emitNotifications();
  }
}

export function clearTeacherErrors(): void {
  if (activeNotifications.length > 0) {
    activeNotifications = [];
    emitNotifications();
  }
}

export function getActiveTeacherErrors(): TeacherErrorNotification[] {
  return [...activeNotifications];
}

/**
 * Installs global window error & unhandledrejection listeners once so uncaught async/runtime
 * failures are logged cleanly and never fail silently.
 */
export function installGlobalErrorHandlers(): () => void {
  if (typeof window === 'undefined') return () => {};

  const handleWindowError = (event: ErrorEvent) => {
    const err = event.error || new Error(event.message || 'Unhandled runtime error');
    if (isIgnorableError(err)) return;
    trackError(err, {
      operation: 'window:error',
      category: 'runtime',
      notifyUser: false,
    });
  };

  const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
    const reason = event.reason;
    if (isIgnorableError(reason)) return;
    trackError(reason, {
      operation: 'window:unhandledrejection',
      category: 'runtime',
      notifyUser: false,
    });
  };

  window.addEventListener('error', handleWindowError);
  window.addEventListener('unhandledrejection', handleUnhandledRejection);

  return () => {
    window.removeEventListener('error', handleWindowError);
    window.removeEventListener('unhandledrejection', handleUnhandledRejection);
  };
}
