import 'dotenv/config';
import crypto from 'crypto';
import express, { Request, Response, NextFunction } from 'express';
import multer from 'multer';
import path from 'path';
import zlib from 'zlib';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import {
  aiRateLimiter,
  AuthenticatedRequest,
  chunkUploadRateLimiter,
  resolveAdminStatus,
  verifyFirebaseToken,
} from './server/authMiddleware';
import { handleAdminCreateTeacher } from './server/adminTeacherApi';
import { registerAiStudioRoutes } from './server/aiStudioRoutes';
import { registerEmbedRoutes } from './server/embedRoutes';
import { registerExportRoutes } from './server/exportRoutes';
import { registerSlideMediaRoutes } from './server/slideMediaRoutes';
import {
  getActiveAiPlatformSnapshot,
  getAiProviderChainStatus,
  parseAiAgentPreference,
  runWithPreferredAiAgent,
} from './server/aiFailoverProvider';
import {
  enforceTeacherDailyQuota,
  getAllTrackedTeacherDailyQuotas,
  getTeacherDailyQuotaSnapshotHydrated,
  getUtcDateKey,
} from './server/teacherDailyQuota';
import { logInfo } from './server/logger';
import {
  analyzeLessonFiles,
  generateFullLessonPackage,
  getGeminiRuntimeStatus,
} from './server/geminiService';
import type { NewProjectFormInput, SourceAnalysis } from './src/types/lesson';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Strict security allowlist for lesson source uploads (explicitly blocks executables)
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/x-pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/png',
  'image/x-png',
  'image/jpeg',
  'image/jpg',
  'image/pjpeg',
  'image/jfif',
  'image/webp',
  'image/heic',
  'image/heif',
  'image/heic-sequence',
  'image/heif-sequence',
  'image/gif',
  'image/bmp',
  'image/x-ms-bmp',
  'image/avif',
  'text/plain',
  'text/markdown',
]);

const ALLOWED_EXTENSIONS = new Set([
  '.pdf',
  '.docx',
  '.png',
  '.jpg',
  '.jpeg',
  '.jfif',
  '.webp',
  '.heic',
  '.heif',
  '.gif',
  '.bmp',
  '.avif',
  '.txt',
  '.md',
]);

const BLOCKED_EXECUTABLE_EXTENSIONS = new Set([
  '.exe', '.sh', '.bat', '.cmd', '.com', '.msi', '.dll', '.js', '.mjs', '.cjs',
  '.php', '.py', '.rb', '.pl', '.ps1', '.vbs', '.scr', '.apk', '.dmg', '.bin', '.jar',
  '.html', '.htm', '.svg', '.zip', '.rar', '.7z', '.tar', '.gz',
]);

const HEIF_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1', 'heif', 'heim', 'heis', 'hevm', 'hevs']);

function isPlainTextBuffer(buffer: Buffer): boolean {
  if (buffer.length === 0) return false;
  // Reject binary payloads containing NUL bytes masquerading as .txt / .md
  const sampleLen = Math.min(buffer.length, 4096);
  for (let i = 0; i < sampleLen; i++) {
    if (buffer[i] === 0x00) return false;
  }
  return true;
}

/**
 * Inspects actual file magic bytes rather than trusting mobile filenames/extensions.
 * Handles CamScanner PDFs with leading BOM/whitespace, WhatsApp/Telegram images whose
 * extensions do not match their real encoding (e.g. WebP named .jpg), extensionless
 * Android picker files, and native iPhone/Samsung HEIC/HEIF camera images.
 * Returns a Gemini-compatible canonical MIME type or null if unsupported/unsafe.
 */
function detectSafeMimeFromBuffer(
  buffer: Buffer,
  declaredMime: string,
  ext: string
): string | null {
  if (!buffer || buffer.length < 2) return null;

  // 1. PDF (%PDF- anywhere within the first 1024 bytes — supports mobile scanner headers/BOMs)
  const pdfWindow = buffer.subarray(0, Math.min(buffer.length, 1024));
  if (pdfWindow.indexOf('%PDF-') !== -1) {
    return 'application/pdf';
  }

  // 2. PNG (89 50 4E 47 0D 0A 1A 0A)
  if (
    buffer.length >= 4 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return 'image/png';
  }

  // 3. JPEG / JFIF (FF D8 FF)
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }

  // 4. WebP (RIFF....WEBP)
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }

  // 5. HEIC / HEIF ISO BMFF container (....ftyp<brand>)
  if (buffer.length >= 12 && buffer.subarray(4, 8).toString('ascii') === 'ftyp') {
    const majorBrand = buffer.subarray(8, 12).toString('ascii').toLowerCase();
    if (HEIF_BRANDS.has(majorBrand)) {
      return majorBrand.startsWith('heif') || majorBrand === 'mif1' || majorBrand === 'msf1'
        ? 'image/heif'
        : 'image/heic';
    }
    // Also inspect compatible brands in the ftyp box
    const boxSize = Math.min(buffer.length, Math.max(16, buffer.readUInt32BE(0)));
    for (let offset = 16; offset + 4 <= Math.min(boxSize, 64); offset += 4) {
      const brand = buffer.subarray(offset, offset + 4).toString('ascii').toLowerCase();
      if (HEIF_BRANDS.has(brand)) {
        return 'image/heic';
      }
    }
  }

  // 6. Microsoft Word (.docx) — verify PK ZIP signature and extract word/document.xml safely
  if (
    buffer.length >= 30 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    buffer[2] === 0x03 &&
    buffer[3] === 0x04 &&
    (ext === '.docx' ||
      (declaredMime || '').toLowerCase() ===
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
  ) {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }

  // 7. Plain text / Markdown (strictly only when declared as text or .txt/.md and free of NUL bytes)
  const lowerMime = (declaredMime || '').toLowerCase();
  if (
    (ext === '.txt' || ext === '.md' || lowerMime === 'text/plain' || lowerMime === 'text/markdown') &&
    isPlainTextBuffer(buffer)
  ) {
    return ext === '.md' || lowerMime === 'text/markdown' ? 'text/markdown' : 'text/plain';
  }

  return null;
}

/**
 * Safely extracts UTF-8 text from a .docx ZIP buffer (word/document.xml) using Node's built-in zlib
 * without executing any external code or accepting non-DOCX archives.
 */
function extractDocxPlainText(buffer: Buffer): string | null {
  try {
    // Locate End of Central Directory (EOCD) signature 0x06054b50 from the end
    const minOffset = Math.max(0, buffer.length - 65557);
    let eocdOffset = -1;
    for (let i = buffer.length - 22; i >= minOffset; i--) {
      if (
        buffer[i] === 0x50 &&
        buffer[i + 1] === 0x4b &&
        buffer[i + 2] === 0x05 &&
        buffer[i + 3] === 0x06
      ) {
        eocdOffset = i;
        break;
      }
    }
    if (eocdOffset < 0) return null;

    const cdSize = buffer.readUInt32LE(eocdOffset + 12);
    const cdOffset = buffer.readUInt32LE(eocdOffset + 16);
    if (cdOffset + cdSize > buffer.length) return null;

    let pos = cdOffset;
    const end = cdOffset + cdSize;
    while (pos + 46 <= end) {
      if (
        buffer[pos] !== 0x50 ||
        buffer[pos + 1] !== 0x4b ||
        buffer[pos + 2] !== 0x01 ||
        buffer[pos + 3] !== 0x02
      ) {
        break;
      }
      const compressionMethod = buffer.readUInt16LE(pos + 10);
      const compressedSize = buffer.readUInt32LE(pos + 20);
      const uncompressedSize = buffer.readUInt32LE(pos + 24);
      const nameLen = buffer.readUInt16LE(pos + 28);
      const extraLen = buffer.readUInt16LE(pos + 30);
      const commentLen = buffer.readUInt16LE(pos + 32);
      const localHeaderOffset = buffer.readUInt32LE(pos + 42);
      const entryName = buffer.subarray(pos + 46, pos + 46 + nameLen).toString('utf8');
      pos += 46 + nameLen + extraLen + commentLen;

      if (entryName !== 'word/document.xml') continue;
      // Guard against zip bombs (cap extracted XML at 4MB)
      if (uncompressedSize > 4 * 1024 * 1024 || compressedSize > 4 * 1024 * 1024) {
        return null;
      }
      if (localHeaderOffset + 30 > buffer.length) return null;
      const localNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
      const localExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
      const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
      const dataEnd = dataStart + compressedSize;
      if (dataEnd > buffer.length) return null;

      const rawSlice = buffer.subarray(dataStart, dataEnd);
      const xmlBuf =
        compressionMethod === 0
          ? rawSlice
          : compressionMethod === 8
          ? zlib.inflateRawSync(rawSlice, { maxOutputLength: 4 * 1024 * 1024 })
          : null;
      if (!xmlBuf) return null;

      const xml = xmlBuf.toString('utf8');
      const text = xml
        .replace(/<w:p[^>]*>/g, '\n')
        .replace(/<w:tab\/>/g, ' ')
        .replace(/<w:br[^>]*\/>/g, '\n')
        .replace(/<[^>]+>/g, '')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/\n{3,}/g, '\n\n')
        .trim();
      return text.length > 0 ? text.slice(0, 60000) : null;
    }
    return null;
  } catch {
    return null;
  }
}

function prepareValidatedUploadFile(
  rawName: string | undefined,
  declaredMime: string | undefined,
  buffer: Buffer
): { ok: true; file: { originalname: string; mimetype: string; buffer: Buffer } } | { ok: false; error: string } {
  const ext = path.extname(rawName || '').toLowerCase();
  if (ext && BLOCKED_EXECUTABLE_EXTENSIONS.has(ext)) {
    return { ok: false, error: 'الملفات التنفيذية غير مسموح برفعها لأسباب أمنية.' };
  }
  const detectedMime = detectSafeMimeFromBuffer(buffer, declaredMime || '', ext);
  if (!detectedMime) {
    const displayName = path.basename(rawName || 'ملف').slice(0, 80);
    return {
      ok: false,
      error: `تعذر قراءة صيغة الملف (${displayName}). يرجى التأكد أنه ملف PDF أو Word (.docx) أو صورة (JPG / PNG / WEBP / HEIC) غير تالفة.`,
    };
  }
  if (detectedMime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
    const extracted = extractDocxPlainText(buffer);
    if (!extracted) {
      const displayName = path.basename(rawName || 'مستند Word').slice(0, 80);
      return {
        ok: false,
        error: `تعذر استخراج النص من ملف Word (${displayName}). تأكد أنه ملف DOCX غير محمي بكلمة مرور أو احفظه بصيغة PDF.`,
      };
    }
    return {
      ok: true,
      file: {
        originalname: normalizeUploadedFilename(rawName, 'text/plain'),
        mimetype: 'text/plain',
        buffer: Buffer.from(extracted, 'utf8'),
      },
    };
  }
  return {
    ok: true,
    file: {
      originalname: normalizeUploadedFilename(rawName, detectedMime),
      mimetype: detectedMime,
      buffer,
    },
  };
}

function normalizeUploadedFilename(rawName: string | undefined, detectedMime: string): string {
  let decoded = (rawName || '').trim();
  // Multer decodes non-ASCII UTF-8 multipart filenames as latin1 by default
  if (decoded && /[\u0080-\u00ff]/.test(decoded) && !/[\u0600-\u06FF]/.test(decoded)) {
    try {
      const utf8Attempt = Buffer.from(decoded, 'latin1').toString('utf8');
      if (utf8Attempt && !utf8Attempt.includes('\uFFFD')) {
        decoded = utf8Attempt;
      }
    } catch {
      // Keep original if decoding fails
    }
  }
  const base = path.basename(decoded || 'lesson_file').slice(0, 110);
  if (path.extname(base)) return base;
  const fallbackExt =
    detectedMime === 'application/pdf'
      ? '.pdf'
      : detectedMime === 'image/png'
      ? '.png'
      : detectedMime === 'image/webp'
      ? '.webp'
      : detectedMime === 'image/heic'
      ? '.heic'
      : detectedMime === 'image/heif'
      ? '.heif'
      : detectedMime === 'text/markdown'
      ? '.md'
      : detectedMime === 'text/plain'
      ? '.txt'
      : '.jpg';
  return `${base}${fallbackExt}`;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 20 * 1024 * 1024, // 20 MB per file
    files: 4,
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const mime = (file.mimetype || '').toLowerCase().split(';')[0].trim();

    if (ext && BLOCKED_EXECUTABLE_EXTENSIONS.has(ext)) {
      cb(new Error('الملفات التنفيذية غير مسموح برفعها لأسباب أمنية.'));
      return;
    }

    const isAllowedExt = Boolean(ext) && ALLOWED_EXTENSIONS.has(ext);
    const isAllowedMime = ALLOWED_MIME_TYPES.has(mime);
    const isGenericBrowserMime =
      mime === '' || mime === 'application/octet-stream' || mime === 'binary/octet-stream';

    // Mobile pickers (Android/iOS/WhatsApp) may omit extension OR send generic octet-stream MIME.
    // Accept when either extension or MIME is allowlisted, or when extensionless generic binary
    // (actual magic bytes are strictly enforced immediately after Multer buffers the file).
    if (isAllowedExt || isAllowedMime || (!ext && isGenericBrowserMime)) {
      cb(null, true);
      return;
    }

    cb(
      new Error(
        'نوع الملف غير مدعوم. يُسمح فقط بملفات PDF وصور صفحات الكتاب (JPG / PNG / WEBP / HEIC) والمستندات النصية.'
      )
    );
  },
});

const clampedOptionalString = (max: number) =>
  z
    .string()
    .optional()
    .transform((v) => (typeof v === 'string' ? v.trim().slice(0, max) : undefined));

const clampedString = (max: number, fallback = '') =>
  z
    .string()
    .optional()
    .transform((v) => {
      const cleaned = typeof v === 'string' ? v.trim().slice(0, max) : '';
      return cleaned || fallback;
    });

const analyzeMetadataSchema = z.object({
  title: clampedOptionalString(200),
  subject: clampedOptionalString(120),
  stage: clampedOptionalString(100),
  grade: clampedOptionalString(100),
  semester: clampedOptionalString(80),
  durationMinutes: z.coerce.number().min(10).max(240).optional(),
  studentLevel: clampedOptionalString(80),
  language: z.enum(['ar', 'en']).optional(),
  lessonType: clampedOptionalString(100),
  requestedSlides: z.coerce.number().min(4).max(40).optional(),
  interactivityLevel: clampedOptionalString(60),
  teachingStyle: clampedOptionalString(100),
  rawTextNotes: clampedOptionalString(40000),
});

const generatePackageSchema = z.object({
  form: z.object({
    title: z
      .string()
      .transform((v) => v.trim().slice(0, 200))
      .refine((v) => v.length >= 1, { message: 'عنوان الدرس مطلوب' }),
    subject: z
      .string()
      .transform((v) => v.trim().slice(0, 120))
      .refine((v) => v.length >= 1, { message: 'المادة الدراسية مطلوبة' }),
    stage: clampedString(100, ''),
    grade: clampedString(100, ''),
    semester: clampedString(80, ''),
    durationMinutes: z.coerce.number().min(10).max(240).default(35),
    studentLevel: clampedString(80, 'متوسط'),
    language: z.enum(['ar', 'en']).default('ar'),
    lessonType: clampedString(100, ''),
    requestedSlides: z.coerce.number().min(4).max(40).default(12),
    interactivityLevel: clampedString(60, 'متوسط'),
    teachingStyle: clampedString(100, 'التعلم النشط'),
    rawTextNotes: clampedOptionalString(40000),
  }),
  analysis: z.record(z.string(), z.unknown()),
  requestedOutputs: z
    .array(
      z.enum([
        'plan',
        'assistant',
        'interactive',
        'presentation',
        'flashcards',
        'mindmap',
        'competition',
        'game',
        'reel',
        'questions',
      ])
    )
    .min(1)
    .max(10)
    .optional(),
});

function formatAiError(err: unknown, fallbackArabic: string): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : '';
  if (raw.includes('GEMINI_API_KEY') || raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED')) {
    return {
      status: 503,
      message: 'تعذر الاتصال بخدمة الذكاء الاصطناعي. يرجى التحقق من إعداد مفتاح الخدمة في الخادم.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    const retryMatch =
      raw.match(/retry in\s+(\d+(?:\.\d+)?)s/i) || raw.match(/"retryDelay"\s*:\s*"(\d+)s"/i);
    const waitSeconds = retryMatch ? Math.ceil(Number(retryMatch[1])) : 0;
    const isDailyCap =
      raw.includes('PerDay') ||
      raw.includes('per day') ||
      raw.includes('free_tier_requests') ||
      waitSeconds > 180;
    if (isDailyCap) {
      return {
        status: 429,
        message:
          'تم استنفاد الحصة اليومية المجانية لطلبات الذكاء الاصطناعي على هذا المفتاح. يمكنك اختيار مفتاح مفعّل الفوترة من Settings > Secrets لرفع الحصة اليومية، أو إعادة المحاولة لاحقًا.',
      };
    }
    return {
      status: 429,
      message:
        waitSeconds >= 1 && waitSeconds <= 180
          ? `تم بلوغ الحد المؤقت لطلبات الذكاء الاصطناعي في الدقيقة. يرجى الانتظار ${waitSeconds} ثانية ثم إعادة المحاولة.`
          : 'تم بلوغ الحد المؤقت لطلبات الخدمة. يرجى الانتظار دقيقة ثم المحاولة مرة أخرى.',
    };
  }
  if (raw.toLowerCase().includes('timeout')) {
    return {
      status: 504,
      message: 'استغرقت استجابة الذكاء الاصطناعي وقتًا أطول من المعتاد. يرجى إعادة المحاولة أو تقليل عدد صفحات الملف المرفوع.',
    };
  }
  if (
    raw.includes('503') ||
    raw.includes('UNAVAILABLE') ||
    raw.includes('high demand') ||
    raw.includes('Backup provider') ||
    raw.includes('NO_BACKUP_AI_PROVIDERS_CONFIGURED')
  ) {
    return {
      status: 503,
      message: 'خوادم الذكاء الاصطناعي تواجه ضغطًا مرتفعًا مؤقتًا حاليًا. يرجى إعادة المحاولة بعد لحظات قليلة.',
    };
  }
  return { status: 500, message: fallbackArabic };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16mb' }));

  // Basic security headers (preserving iframe compatibility for preview)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'microphone=(), camera=(), geolocation=()');
    next();
  });

  // Cached live connectivity probe (45s TTL) so ConnectivityMonitor gets real service status without spamming upstream APIs
  let cachedHealthSnapshot: {
    checkedAt: number;
    geminiConfigured: boolean;
    aiReachable: boolean;
    aiLatencyMs: number | null;
    firebaseReachable: boolean;
    firebaseLatencyMs: number | null;
  } | null = null;
  const HEALTH_CACHE_TTL_MS = 45_000;

  async function runServiceHealthProbes(forceRefresh: boolean) {
    const now = Date.now();
    if (!forceRefresh && cachedHealthSnapshot && now - cachedHealthSnapshot.checkedAt < HEALTH_CACHE_TTL_MS) {
      return cachedHealthSnapshot;
    }

    const geminiKey = (process.env.GEMINI_API_KEY || '').trim();
    const geminiConfigured = Boolean(geminiKey && geminiKey !== 'MY_GEMINI_API_KEY');

    const [aiResult, firebaseResult] = await Promise.all([
      (async () => {
        if (!geminiConfigured) {
          return { reachable: false, latencyMs: null as number | null };
        }
        const started = Date.now();
        try {
          const resp = await fetch(
            'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1',
            {
              method: 'GET',
              headers: { 'x-goog-api-key': geminiKey },
              signal: AbortSignal.timeout(5_000),
            }
          );
          return {
            reachable: resp.ok,
            latencyMs: Date.now() - started,
          };
        } catch {
          return { reachable: false, latencyMs: Date.now() - started };
        }
      })(),
      (async () => {
        const started = Date.now();
        try {
          // Lightweight reachability check against Firebase Firestore REST origin (0 Firestore read units consumed)
          const resp = await fetch('https://firestore.googleapis.com/', {
            method: 'HEAD',
            signal: AbortSignal.timeout(5_000),
          });
          // Any HTTP response (including 404 from root path) confirms Firebase network reachability
          return {
            reachable: resp.status > 0 && resp.status < 500,
            latencyMs: Date.now() - started,
          };
        } catch {
          return { reachable: false, latencyMs: Date.now() - started };
        }
      })(),
    ]);

    cachedHealthSnapshot = {
      checkedAt: Date.now(),
      geminiConfigured,
      aiReachable: aiResult.reachable,
      aiLatencyMs: aiResult.latencyMs,
      firebaseReachable: firebaseResult.reachable,
      firebaseLatencyMs: firebaseResult.latencyMs,
    };
    return cachedHealthSnapshot;
  }

  // Per-IP sliding-window guard for ?force=1 health probes (max 6 forced probes per 5 min per IP)
  const FORCE_HEALTH_WINDOW_MS = 5 * 60 * 1000;
  const FORCE_HEALTH_MAX_PER_WINDOW = 6;
  const forcedHealthProbeLog = new Map<string, number[]>();

  function allowForcedHealthProbe(req: Request): boolean {
    const ip = (
      (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim() ||
      req.ip ||
      'unknown'
    ).slice(0, 80);
    const now = Date.now();
    const cutoff = now - FORCE_HEALTH_WINDOW_MS;
    const recent = (forcedHealthProbeLog.get(ip) || []).filter((ts) => ts > cutoff);
    if (recent.length >= FORCE_HEALTH_MAX_PER_WINDOW) {
      forcedHealthProbeLog.set(ip, recent);
      return false;
    }
    recent.push(now);
    forcedHealthProbeLog.set(ip, recent);

    if (forcedHealthProbeLog.size > 500) {
      for (const [key, timestamps] of forcedHealthProbeLog.entries()) {
        const alive = timestamps.filter((ts) => ts > cutoff);
        if (alive.length === 0) forcedHealthProbeLog.delete(key);
        else forcedHealthProbeLog.set(key, alive);
      }
    }
    return true;
  }

  // Propagate user-selected AI agent preference (X-AI-Agent) safely across async API handlers & background jobs
  app.use('/api', (req, _res, next) => {
    const preferredAgent = parseAiAgentPreference(req.header('x-ai-agent'));
    runWithPreferredAiAgent(preferredAgent, () => next());
  });

  // Health endpoint for ConnectivityMonitor (returns safe boolean reachability & latency only — never secrets)
  app.get('/api/health', async (req, res) => {
    const wantsForce = req.query.force === '1';
    const force = wantsForce && allowForcedHealthProbe(req);
    const snapshot = await runServiceHealthProbes(force);
    const aiPlatform = getActiveAiPlatformSnapshot(getGeminiRuntimeStatus());
    res.json({
      ok: true,
      checkedAt: new Date(snapshot.checkedAt).toISOString(),
      geminiConfigured: snapshot.geminiConfigured,
      aiPlatform,
      services: {
        ai: {
          status: snapshot.aiReachable ? 'online' : 'offline',
          configured: snapshot.geminiConfigured || aiPlatform.configuredCount > 0,
          latencyMs: snapshot.aiLatencyMs,
        },
        firebase: {
          status: snapshot.firebaseReachable ? 'online' : 'offline',
          latencyMs: snapshot.firebaseLatencyMs,
        },
      },
    });
  });

  // Verify authenticated teacher private workspace boundary
  app.get('/api/cloud/verify-workspace', verifyFirebaseToken, (req: AuthenticatedRequest, res: Response) => {
    res.json({
      ok: true,
      uid: req.user?.uid,
      email: req.user?.email,
      emailVerified: Boolean(req.user?.emailVerified),
      storagePrefix: `teachers/${req.user?.uid}/projects`,
    });
  });

  // Authenticated teacher daily AI quota + multi-provider failover readiness status (never exposes keys)
  app.get('/api/ai/quota-status', verifyFirebaseToken, async (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user?.uid;
    if (!uid) {
      res.status(401).json({ error: 'يلزم تسجيل الدخول بحساب معلّم لعرض الرصيد اليومي.' });
      return;
    }
    const geminiMeta = getGeminiRuntimeStatus();
    const quota = await getTeacherDailyQuotaSnapshotHydrated(req);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      quota,
      providers: getAiProviderChainStatus(geminiMeta),
      aiPlatform: getActiveAiPlatformSnapshot(geminiMeta),
    });
  });

  // Admin-only snapshot of today's tracked AI quota consumption across teachers (never exposes keys)
  app.get('/api/admin/teachers/quotas', verifyFirebaseToken, async (req: AuthenticatedRequest, res: Response) => {
    const isAdmin = await resolveAdminStatus(req);
    if (!isAdmin) {
      res.status(403).json({ error: 'هذه الصلاحية مخصصة لمدير المنصة فقط.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      dateKey: getUtcDateKey(),
      usageByUid: getAllTrackedTeacherDailyQuotas(),
    });
  });

  // Admin API: Register new teacher by email with guaranteed-unique file number stored in Firestore
  app.post(
    '/api/admin/teachers',
    verifyFirebaseToken,
    aiRateLimiter(40, 10 * 60 * 1000),
    handleAdminCreateTeacher
  );

  // Authenticated interactive embed resolver routes (Wordwall oEmbed)
  registerEmbedRoutes(app);

  // 1. Analyze uploaded PDF / Images / Lesson Notes via Gemini Multimodal
  app.post(
    '/api/ai/analyze',
    verifyFirebaseToken,
    aiRateLimiter(20, 10 * 60 * 1000),
    enforceTeacherDailyQuota('ai_op'),
    upload.array('files', 4),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const uploadedFiles = (req.files as Express.Multer.File[]) || [];
        const metadataRaw = typeof req.body?.metadata === 'string' ? req.body.metadata : '{}';
        let parsedJson: unknown = {};
        try {
          parsedJson = JSON.parse(metadataRaw);
        } catch {
          res.status(400).json({ error: 'بيانات النموذج غير صالحة.' });
          return;
        }

        const metaResult = analyzeMetadataSchema.safeParse(parsedJson);
        if (!metaResult.success) {
          console.warn('Analyze metadata validation failed:', metaResult.error.issues);
          res.status(400).json({ error: 'حقول بيانات الدرس غير صالحة أو تتجاوز الطول المسموح.' });
          return;
        }
        const formInput: Partial<NewProjectFormInput> = metaResult.data;

        if (uploadedFiles.length === 0 && !formInput.rawTextNotes?.trim()) {
          res.status(400).json({ error: 'يرجى رفع ملف درس (PDF أو صور) أو إدخال نص الدرس أولاً.' });
          return;
        }

        const validatedFiles = [];
        for (const file of uploadedFiles) {
          const checked = prepareValidatedUploadFile(file.originalname, file.mimetype, file.buffer);
          if (!checked.ok) {
            res.status(400).json({ error: checked.error });
            return;
          }
          validatedFiles.push(checked.file);
        }

        const startedAt = Date.now();
        const result = await analyzeLessonFiles(validatedFiles, formInput);
        console.log(
          `[/api/ai/analyze] OK in ${((Date.now() - startedAt) / 1000).toFixed(1)}s | files=${validatedFiles.length} | tokens=${result.tokensUsed}`
        );

        res.json({
          analysis: result.analysis,
          tokensUsed: result.tokensUsed,
          filesSummary: validatedFiles.map((f) => ({
            name: f.originalname,
            mimeType: f.mimetype,
            sizeBytes: f.buffer.length,
          })),
        });
      } catch (err) {
        console.error('Analyze endpoint error:', err);
        const mapped = formatAiError(err, 'فشل تحليل الملف باستخدام الذكاء الاصطناعي. يرجى التأكد من وضوح الملف والمحاولة مرة أخرى.');
        res.status(mapped.status).json({ error: mapped.message });
      }
    }
  );

  // 1a. Keepalive NDJSON Streaming Analysis Route — prevents Cloud Run / mobile proxy idle timeouts
  app.post(
    '/api/ai/analyze-stream',
    verifyFirebaseToken,
    aiRateLimiter(25, 10 * 60 * 1000),
    enforceTeacherDailyQuota('ai_op'),
    upload.array('files', 4),
    async (req: AuthenticatedRequest, res: Response) => {
      const uploadedFiles = (req.files as Express.Multer.File[]) || [];
      const metadataRaw = typeof req.body?.metadata === 'string' ? req.body.metadata : '{}';
      let parsedJson: unknown = {};
      try {
        parsedJson = JSON.parse(metadataRaw);
      } catch {
        res.status(400).json({ error: 'بيانات النموذج غير صالحة.' });
        return;
      }

      const metaResult = analyzeMetadataSchema.safeParse(parsedJson);
      if (!metaResult.success) {
        res.status(400).json({ error: 'حقول بيانات الدرس غير صالحة أو تتجاوز الطول المسموح.' });
        return;
      }
      const formInput: Partial<NewProjectFormInput> = metaResult.data;

      if (uploadedFiles.length === 0 && !formInput.rawTextNotes?.trim()) {
        res.status(400).json({ error: 'يرجى رفع ملف درس (PDF أو صور) أو إدخال نص الدرس أولاً.' });
        return;
      }

      const validatedFiles = [];
      for (const file of uploadedFiles) {
        const checked = prepareValidatedUploadFile(file.originalname, file.mimetype, file.buffer);
        if (!checked.ok) {
          res.status(400).json({ error: checked.error });
          return;
        }
        validatedFiles.push(checked.file);
      }

      // Immediately open chunked NDJSON response stream so reverse proxies & mobile NATs never time out waiting for TTFB
      res.status(200);
      res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('X-Accel-Buffering', 'no');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();

      let closed = false;
      res.on('close', () => {
        if (!res.writableEnded) {
          closed = true;
        }
      });

      const writeLine = (payload: Record<string, unknown>) => {
        if (closed || res.writableEnded) return;
        try {
          res.write(`${JSON.stringify(payload)}\n`);
        } catch {
          closed = true;
        }
      };

      const startedAt = Date.now();
      writeLine({
        type: 'progress',
        stage: 'uploaded',
        elapsedSec: 0,
        messageAr: 'تم رفع الملف بنجاح، جارٍ فحص الصفحات والبدء بالتحليل...',
        messageEn: 'File uploaded successfully, preparing analysis...',
      });

      const heartbeat = setInterval(() => {
        const elapsedSec = Math.round((Date.now() - startedAt) / 1000);
        writeLine({
          type: 'progress',
          stage: 'heartbeat',
          elapsedSec,
        });
      }, 2500);

      try {
        const result = await analyzeLessonFiles(validatedFiles, formInput, (evt) => {
          writeLine({
            type: 'progress',
            stage: evt.stage,
            elapsedSec: Math.round((Date.now() - startedAt) / 1000),
            messageAr: evt.messageAr,
            messageEn: evt.messageEn,
          });
        });

        console.log(
          `[/api/ai/analyze-stream] OK in ${((Date.now() - startedAt) / 1000).toFixed(1)}s | files=${validatedFiles.length} | tokens=${result.tokensUsed}`
        );

        writeLine({
          type: 'result',
          analysis: result.analysis,
          tokensUsed: result.tokensUsed,
          filesSummary: validatedFiles.map((f) => ({
            name: f.originalname,
            mimeType: f.mimetype,
            sizeBytes: f.buffer.length,
          })),
        });
      } catch (err) {
        (res.locals.refundDailyQuota as (() => void) | undefined)?.();
        console.error('Analyze stream endpoint error:', err);
        const mapped = formatAiError(
          err,
          'تعذر تحليل الملف باستخدام الذكاء الاصطناعي. يرجى المحاولة مرة أخرى.'
        );
        writeLine({
          type: 'error',
          status: mapped.status,
          error: mapped.message,
        });
      } finally {
        clearInterval(heartbeat);
        if (!res.writableEnded) {
          res.end();
        }
      }
    }
  );

  // 1b. Mobile-resilient JSON Base64 fallback for environments/WebViews where multipart FormData fails
  const analyzeJsonPayloadSchema = z.object({
    metadata: analyzeMetadataSchema.optional(),
    files: z
      .array(
        z.object({
          name: z.string().max(180).default('lesson_file'),
          mimeType: z.string().max(120).optional().default(''),
          dataBase64: z.string().min(4).max(16_000_000),
        })
      )
      .max(4)
      .default([]),
  });

  app.post(
    '/api/ai/analyze-json',
    verifyFirebaseToken,
    aiRateLimiter(20, 10 * 60 * 1000),
    enforceTeacherDailyQuota('ai_op'),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const parsed = analyzeJsonPayloadSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'بيانات الملفات المرفوعة غير صالحة أو تتجاوز الحد المسموح.' });
          return;
        }
        const formInput: Partial<NewProjectFormInput> = parsed.data.metadata ?? {};
        if (parsed.data.files.length === 0 && !formInput.rawTextNotes?.trim()) {
          res.status(400).json({ error: 'يرجى رفع ملف درس (PDF أو Word أو صور) أو إدخال نص الدرس أولاً.' });
          return;
        }

        const validatedFiles = [];
        for (const item of parsed.data.files) {
          const cleanBase64 = item.dataBase64.replace(/^data:[^;]+;base64,/, '');
          const buffer = Buffer.from(cleanBase64, 'base64');
          if (buffer.length === 0 || buffer.length > 15 * 1024 * 1024) {
            res.status(400).json({ error: `حجم الملف (${path.basename(item.name)}) غير صالح أو يتجاوز الحد المسموح.` });
            return;
          }
          const checked = prepareValidatedUploadFile(item.name, item.mimeType, buffer);
          if (!checked.ok) {
            res.status(400).json({ error: checked.error });
            return;
          }
          validatedFiles.push(checked.file);
        }

        const startedAt = Date.now();
        const result = await analyzeLessonFiles(validatedFiles, formInput);
        console.log(
          `[/api/ai/analyze-json] OK in ${((Date.now() - startedAt) / 1000).toFixed(1)}s | files=${validatedFiles.length} | tokens=${result.tokensUsed}`
        );

        res.json({
          analysis: result.analysis,
          tokensUsed: result.tokensUsed,
          filesSummary: validatedFiles.map((f) => ({
            name: f.originalname,
            mimeType: f.mimetype,
            sizeBytes: f.buffer.length,
          })),
        });
      } catch (err) {
        console.error('Analyze JSON fallback endpoint error:', err);
        const mapped = formatAiError(
          err,
          'فشل تحليل الملف باستخدام الذكاء الاصطناعي. يرجى التأكد من وضوح الملف والمحاولة مرة أخرى.'
        );
        res.status(mapped.status).json({ error: mapped.message });
      }
    }
  );

  // 1c. Resumable Chunked Upload Session Store (for large PDFs & multi-photo uploads on weak/unstable networks)
  interface ChunkedFileBucket {
    name: string;
    mimeType: string;
    totalChunks: number;
    totalBytes: number;
    chunks: Map<number, Buffer>;
  }
  interface ChunkUploadSession {
    uploadId: string;
    ownerUid: string;
    createdAt: number;
    updatedAt: number;
    totalStoredBytes: number;
    files: Map<number, ChunkedFileBucket>;
  }

  const chunkUploadSessions = new Map<string, ChunkUploadSession>();
  const CHUNK_SESSION_TTL_MS = 15 * 60 * 1000;
  const MAX_CHUNK_SESSIONS = 120;
  const MAX_SESSION_BYTES = 24 * 1024 * 1024;
  const MAX_CHUNKS_PER_FILE = 80;

  const pruneExpiredChunkSessions = () => {
    const now = Date.now();
    for (const [id, session] of chunkUploadSessions.entries()) {
      if (now - session.updatedAt > CHUNK_SESSION_TTL_MS) {
        chunkUploadSessions.delete(id);
      }
    }
    if (chunkUploadSessions.size > MAX_CHUNK_SESSIONS) {
      const oldest = Array.from(chunkUploadSessions.values()).sort((a, b) => a.updatedAt - b.updatedAt);
      for (const s of oldest.slice(0, chunkUploadSessions.size - MAX_CHUNK_SESSIONS)) {
        chunkUploadSessions.delete(s.uploadId);
      }
    }
  };

  // Periodic background sweep so abandoned chunk uploads never hold RAM between requests
  const chunkCleanupTimer = setInterval(() => {
    const before = chunkUploadSessions.size;
    pruneExpiredChunkSessions();
    if (before > chunkUploadSessions.size) {
      logInfo('chunk_sessions_pruned', { removed: before - chunkUploadSessions.size });
    }
  }, 5 * 60 * 1000);
  chunkCleanupTimer.unref?.();

  const uploadChunkSchema = z.object({
    uploadId: z.string().regex(/^[a-zA-Z0-9_-]{8,64}$/),
    fileIndex: z.coerce.number().int().min(0).max(3),
    fileName: z.string().trim().min(1).max(180),
    mimeType: z.string().max(120).optional().default(''),
    chunkIndex: z.coerce.number().int().min(0).max(MAX_CHUNKS_PER_FILE - 1),
    totalChunks: z.coerce.number().int().min(1).max(MAX_CHUNKS_PER_FILE),
    totalBytes: z.coerce.number().int().min(1).max(21 * 1024 * 1024),
    chunkBase64: z.string().min(1).max(1_400_000),
  });

  app.post(
    '/api/ai/upload-chunk',
    verifyFirebaseToken,
    chunkUploadRateLimiter(240, 10 * 60 * 1000),
    (req: AuthenticatedRequest, res: Response) => {
      pruneExpiredChunkSessions();
      const parsed = uploadChunkSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'بيانات جزء الملف غير صالحة أو تتجاوز الحد المسموح.' });
        return;
      }

      const { uploadId, fileIndex, fileName, mimeType, chunkIndex, totalChunks, totalBytes, chunkBase64 } =
        parsed.data;

      if (chunkIndex >= totalChunks) {
        res.status(400).json({ error: 'رقم الجزء يتجاوز إجمالي أجزاء الملف.' });
        return;
      }

      const ownerUid = req.user?.uid;
      if (!ownerUid) {
        res.status(401).json({ error: 'يلزم تسجيل الدخول بحساب معلّم لإتمام رفع الملفات.' });
        return;
      }

      let session = chunkUploadSessions.get(uploadId);
      if (session) {
        if (session.ownerUid !== ownerUid) {
          res.status(403).json({ error: 'غير مصرح بالوصول إلى جلسة الرفع هذه.' });
          return;
        }
      } else {
        session = {
          uploadId,
          ownerUid,
          createdAt: Date.now(),
          updatedAt: Date.now(),
          totalStoredBytes: 0,
          files: new Map(),
        };
        chunkUploadSessions.set(uploadId, session);
      }

      const cleanBase64 = chunkBase64.replace(/^data:[^;]+;base64,/, '');
      const chunkBuffer = Buffer.from(cleanBase64, 'base64');
      if (chunkBuffer.length === 0 || chunkBuffer.length > 1024 * 1024) {
        res.status(400).json({ error: 'حجم جزء الملف غير صالح.' });
        return;
      }

      let fileBucket = session.files.get(fileIndex);
      if (!fileBucket) {
        fileBucket = {
          name: path.basename(fileName).slice(0, 140) || `lesson_${fileIndex + 1}`,
          mimeType,
          totalChunks,
          totalBytes,
          chunks: new Map(),
        };
        session.files.set(fileIndex, fileBucket);
      } else if (fileBucket.totalChunks !== totalChunks) {
        // Reset file bucket if client restarted with a different chunk plan
        for (const existing of fileBucket.chunks.values()) {
          session.totalStoredBytes = Math.max(0, session.totalStoredBytes - existing.length);
        }
        fileBucket.chunks.clear();
        fileBucket.name = path.basename(fileName).slice(0, 140) || fileBucket.name;
        fileBucket.mimeType = mimeType;
        fileBucket.totalChunks = totalChunks;
        fileBucket.totalBytes = totalBytes;
      }

      const prevChunk = fileBucket.chunks.get(chunkIndex);
      const nextTotalBytes =
        session.totalStoredBytes - (prevChunk?.length ?? 0) + chunkBuffer.length;
      if (nextTotalBytes > MAX_SESSION_BYTES) {
        res.status(413).json({ error: 'إجمالي حجم الملفات المرفوعة يتجاوز الحد المسموح به (24 ميجابايت).' });
        return;
      }

      fileBucket.chunks.set(chunkIndex, chunkBuffer);
      session.totalStoredBytes = nextTotalBytes;
      session.updatedAt = Date.now();

      res.json({
        ok: true,
        uploadId,
        fileIndex,
        chunkIndex,
        receivedChunks: fileBucket.chunks.size,
        totalChunks: fileBucket.totalChunks,
      });
    }
  );

  app.delete(
    '/api/ai/upload-chunk/:uploadId',
    verifyFirebaseToken,
    (req: AuthenticatedRequest, res: Response) => {
      const uploadId = typeof req.params.uploadId === 'string' ? req.params.uploadId : '';
      const session = chunkUploadSessions.get(uploadId);
      if (session && session.ownerUid === req.user?.uid) {
        chunkUploadSessions.delete(uploadId);
      }
      res.json({ ok: true });
    }
  );

  const analyzeChunkedSchema = z.object({
    uploadId: z.string().regex(/^[a-zA-Z0-9_-]{8,64}$/),
    fileCount: z.coerce.number().int().min(1).max(4),
    metadata: analyzeMetadataSchema.optional(),
  });

  // 1d. Assemble uploaded chunks and stream lesson analysis via NDJSON keepalive
  app.post(
    '/api/ai/analyze-chunked-stream',
    verifyFirebaseToken,
    aiRateLimiter(25, 10 * 60 * 1000),
    enforceTeacherDailyQuota('ai_op'),
    async (req: AuthenticatedRequest, res: Response) => {
      pruneExpiredChunkSessions();
      const parsed = analyzeChunkedSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'بيانات جلسة الرفع المجزّأ غير صالحة.' });
        return;
      }

      const { uploadId, fileCount } = parsed.data;
      const formInput: Partial<NewProjectFormInput> = parsed.data.metadata ?? {};
      const session = chunkUploadSessions.get(uploadId);

      if (!session) {
        res.status(410).json({
          error: 'انتهت مهلة جلسة رفع الأجزاء المؤقتة. يرجى الضغط على «إعادة المحاولة» لإعادة رفع الملف.',
          code: 'UPLOAD_SESSION_EXPIRED',
        });
        return;
      }

      if (session.ownerUid !== req.user?.uid) {
        res.status(403).json({ error: 'غير مصرح بالوصول إلى جلسة الرفع هذه.' });
        return;
      }

      const missing: Array<{ fileIndex: number; chunkIndex: number }> = [];
      const assembledRaw: Array<{ name: string; mimeType: string; buffer: Buffer }> = [];

      for (let fIdx = 0; fIdx < fileCount; fIdx++) {
        const bucket = session.files.get(fIdx);
        if (!bucket) {
          missing.push({ fileIndex: fIdx, chunkIndex: 0 });
          continue;
        }
        const orderedBuffers: Buffer[] = [];
        for (let cIdx = 0; cIdx < bucket.totalChunks; cIdx++) {
          const chunk = bucket.chunks.get(cIdx);
          if (!chunk) {
            missing.push({ fileIndex: fIdx, chunkIndex: cIdx });
          } else {
            orderedBuffers.push(chunk);
          }
        }
        if (missing.length === 0) {
          assembledRaw.push({
            name: bucket.name,
            mimeType: bucket.mimeType,
            buffer: Buffer.concat(orderedBuffers),
          });
        }
      }

      if (missing.length > 0) {
        res.status(409).json({
          error: 'بعض أجزاء الملف لم تصل كاملةً بسبب انقطاع الشبكة. جارٍ استكمال الأجزاء الناقصة تلقائيًا...',
          code: 'MISSING_CHUNKS',
          missingChunks: missing.slice(0, 20),
        });
        return;
      }

      const validatedFiles = [];
      for (const item of assembledRaw) {
        const checked = prepareValidatedUploadFile(item.name, item.mimeType, item.buffer);
        if (!checked.ok) {
          chunkUploadSessions.delete(uploadId);
          res.status(400).json({ error: checked.error });
          return;
        }
        validatedFiles.push(checked.file);
      }

      session.updatedAt = Date.now();

      res.status(200);
      res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('X-Accel-Buffering', 'no');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();

      let closed = false;
      res.on('close', () => {
        if (!res.writableEnded) {
          closed = true;
        }
      });

      const writeLine = (payload: Record<string, unknown>) => {
        if (closed || res.writableEnded) return;
        try {
          res.write(`${JSON.stringify(payload)}\n`);
        } catch {
          closed = true;
        }
      };

      const startedAt = Date.now();
      writeLine({
        type: 'progress',
        stage: 'uploaded',
        elapsedSec: 0,
        messageAr: 'اكتمل تجميع أجزاء الملف بنجاح، جارٍ البدء بالتحليل...',
        messageEn: 'All file chunks assembled successfully, starting analysis...',
      });

      const heartbeat = setInterval(() => {
        writeLine({
          type: 'progress',
          stage: 'heartbeat',
          elapsedSec: Math.round((Date.now() - startedAt) / 1000),
        });
      }, 2500);

      try {
        const result = await analyzeLessonFiles(validatedFiles, formInput, (evt) => {
          writeLine({
            type: 'progress',
            stage: evt.stage,
            elapsedSec: Math.round((Date.now() - startedAt) / 1000),
            messageAr: evt.messageAr,
            messageEn: evt.messageEn,
          });
        });

        // Clean up chunk buffers only once analysis succeeds so a manual retry skips re-uploading!
        chunkUploadSessions.delete(uploadId);

        console.log(
          `[/api/ai/analyze-chunked-stream] OK in ${((Date.now() - startedAt) / 1000).toFixed(1)}s | files=${validatedFiles.length} | tokens=${result.tokensUsed}`
        );

        writeLine({
          type: 'result',
          analysis: result.analysis,
          tokensUsed: result.tokensUsed,
          filesSummary: validatedFiles.map((f) => ({
            name: f.originalname,
            mimeType: f.mimetype,
            sizeBytes: f.buffer.length,
          })),
        });
      } catch (err) {
        (res.locals.refundDailyQuota as (() => void) | undefined)?.();
        console.error('Analyze chunked stream error:', err);
        const mapped = formatAiError(
          err,
          'تعذر تحليل الملف باستخدام الذكاء الاصطناعي. تم الاحتفاظ بأجزاء الملف المرفوعة لتتمكن من إعادة المحاولة مباشرة.'
        );
        writeLine({
          type: 'error',
          status: mapped.status,
          error: mapped.message,
        });
      } finally {
        clearInterval(heartbeat);
        if (!res.writableEnded) {
          res.end();
        }
      }
    }
  );

  // 1e. Resilient Async Background Analysis Jobs + Short Polling
  // Immune to Cloud Run / reverse-proxy / mobile NAT stream drops on long PDF analyses
  interface AnalyzeJobRecord {
    jobId: string;
    ownerUid: string;
    uploadId?: string;
    status: 'running' | 'done' | 'error';
    stage: string;
    messageAr: string;
    messageEn: string;
    startedAt: number;
    updatedAt: number;
    result?: {
      analysis: SourceAnalysis;
      tokensUsed: number;
      filesSummary: Array<{ name: string; mimeType: string; sizeBytes: number }>;
    };
    error?: string;
    errorStatus?: number;
  }

  const analyzeJobs = new Map<string, AnalyzeJobRecord>();
  const ANALYZE_JOB_TTL_MS = 20 * 60 * 1000;
  const MAX_ANALYZE_JOBS = 80;

  const pruneExpiredAnalyzeJobs = () => {
    const now = Date.now();
    for (const [id, job] of analyzeJobs.entries()) {
      if (now - job.updatedAt > ANALYZE_JOB_TTL_MS) {
        analyzeJobs.delete(id);
      }
    }
    if (analyzeJobs.size > MAX_ANALYZE_JOBS) {
      const oldest = Array.from(analyzeJobs.values()).sort((a, b) => a.updatedAt - b.updatedAt);
      for (const j of oldest.slice(0, analyzeJobs.size - MAX_ANALYZE_JOBS)) {
        analyzeJobs.delete(j.jobId);
      }
    }
  };

  const launchBackgroundAnalyzeJob = (params: {
    ownerUid: string;
    uploadId?: string;
    validatedFiles: Array<{ originalname: string; mimetype: string; buffer: Buffer }>;
    formInput: Partial<NewProjectFormInput>;
    onFailureRefund?: () => void;
  }): AnalyzeJobRecord => {
    pruneExpiredAnalyzeJobs();

    // Deduplicate if the same chunked uploadId already has an active or completed job for this owner
    if (params.uploadId) {
      for (const existing of analyzeJobs.values()) {
        if (
          existing.ownerUid === params.ownerUid &&
          existing.uploadId === params.uploadId &&
          existing.status !== 'error'
        ) {
          existing.updatedAt = Date.now();
          params.onFailureRefund?.();
          return existing;
        }
      }
    }

    const jobId = `job_${crypto.randomBytes(16).toString('hex')}`;
    const now = Date.now();
    const job: AnalyzeJobRecord = {
      jobId,
      ownerUid: params.ownerUid,
      uploadId: params.uploadId,
      status: 'running',
      stage: 'uploaded',
      messageAr: 'اكتمل استلام الملف بنجاح، جارٍ فحص الصفحات والبدء بالتحليل...',
      messageEn: 'File received successfully, inspecting pages and starting analysis...',
      startedAt: now,
      updatedAt: now,
    };
    analyzeJobs.set(jobId, job);

    void (async () => {
      try {
        const result = await analyzeLessonFiles(params.validatedFiles, params.formInput, (evt) => {
          job.stage = evt.stage;
          job.messageAr = evt.messageAr;
          job.messageEn = evt.messageEn;
          job.updatedAt = Date.now();
        });

        if (params.uploadId) {
          chunkUploadSessions.delete(params.uploadId);
        }

        job.status = 'done';
        job.stage = 'done';
        job.messageAr = 'اكتمل تحليل ملف الدرس بنجاح.';
        job.messageEn = 'Lesson file analysis completed successfully.';
        job.updatedAt = Date.now();
        job.result = {
          analysis: result.analysis,
          tokensUsed: result.tokensUsed,
          filesSummary: params.validatedFiles.map((f) => ({
            name: f.originalname,
            mimeType: f.mimetype,
            sizeBytes: f.buffer.length,
          })),
        };
        console.log(
          `[analyze-job:${jobId}] OK in ${((Date.now() - job.startedAt) / 1000).toFixed(1)}s | files=${params.validatedFiles.length} | tokens=${result.tokensUsed}`
        );
      } catch (err) {
        params.onFailureRefund?.();
        console.error(`[analyze-job:${jobId}] error:`, err);
        const mapped = formatAiError(
          err,
          'تعذر تحليل الملف باستخدام الذكاء الاصطناعي. تم الاحتفاظ بالملف المرفوع لتتمكن من إعادة المحاولة مباشرة.'
        );
        job.status = 'error';
        job.stage = 'error';
        job.error = mapped.message;
        job.errorStatus = mapped.status;
        job.updatedAt = Date.now();
      }
    })();

    return job;
  };

  // Start background analysis job from an already chunk-uploaded session
  app.post(
    '/api/ai/analyze-chunked-job',
    verifyFirebaseToken,
    aiRateLimiter(30, 10 * 60 * 1000),
    enforceTeacherDailyQuota('ai_op'),
    (req: AuthenticatedRequest, res: Response) => {
      pruneExpiredChunkSessions();
      const parsed = analyzeChunkedSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'بيانات جلسة الرفع المجزّأ غير صالحة.' });
        return;
      }

      const ownerUid = req.user?.uid;
      if (!ownerUid) {
        res.status(401).json({ error: 'يلزم تسجيل الدخول بحساب معلّم لبدء التحليل.' });
        return;
      }

      const { uploadId, fileCount } = parsed.data;
      const formInput: Partial<NewProjectFormInput> = parsed.data.metadata ?? {};
      const session = chunkUploadSessions.get(uploadId);

      // If chunks were already consumed by a running/completed job for this uploadId, return that job immediately
      for (const existing of analyzeJobs.values()) {
        if (
          existing.ownerUid === ownerUid &&
          existing.uploadId === uploadId &&
          existing.status !== 'error'
        ) {
          (res.locals.refundDailyQuota as (() => void) | undefined)?.();
          res.status(202).json({
            jobId: existing.jobId,
            status: existing.status,
            stage: existing.stage,
            messageAr: existing.messageAr,
            messageEn: existing.messageEn,
          });
          return;
        }
      }

      if (!session) {
        res.status(410).json({
          error: 'انتهت مهلة جلسة رفع الأجزاء المؤقتة. يرجى الضغط على «إعادة المحاولة» لإعادة رفع الملف.',
          code: 'UPLOAD_SESSION_EXPIRED',
        });
        return;
      }

      if (session.ownerUid !== ownerUid) {
        res.status(403).json({ error: 'غير مصرح بالوصول إلى جلسة الرفع هذه.' });
        return;
      }

      const missing: Array<{ fileIndex: number; chunkIndex: number }> = [];
      const assembledRaw: Array<{ name: string; mimeType: string; buffer: Buffer }> = [];

      for (let fIdx = 0; fIdx < fileCount; fIdx++) {
        const bucket = session.files.get(fIdx);
        if (!bucket) {
          missing.push({ fileIndex: fIdx, chunkIndex: 0 });
          continue;
        }
        const orderedBuffers: Buffer[] = [];
        for (let cIdx = 0; cIdx < bucket.totalChunks; cIdx++) {
          const chunk = bucket.chunks.get(cIdx);
          if (!chunk) {
            missing.push({ fileIndex: fIdx, chunkIndex: cIdx });
          } else {
            orderedBuffers.push(chunk);
          }
        }
        if (missing.length === 0) {
          assembledRaw.push({
            name: bucket.name,
            mimeType: bucket.mimeType,
            buffer: Buffer.concat(orderedBuffers),
          });
        }
      }

      if (missing.length > 0) {
        res.status(409).json({
          error: 'بعض أجزاء الملف لم تصل كاملةً بسبب انقطاع الشبكة. جارٍ استكمال الأجزاء الناقصة تلقائيًا...',
          code: 'MISSING_CHUNKS',
          missingChunks: missing.slice(0, 20),
        });
        return;
      }

      const validatedFiles: Array<{ originalname: string; mimetype: string; buffer: Buffer }> = [];
      for (const item of assembledRaw) {
        const checked = prepareValidatedUploadFile(item.name, item.mimeType, item.buffer);
        if (!checked.ok) {
          chunkUploadSessions.delete(uploadId);
          res.status(400).json({ error: checked.error });
          return;
        }
        validatedFiles.push(checked.file);
      }

      session.updatedAt = Date.now();
      const job = launchBackgroundAnalyzeJob({
        ownerUid,
        uploadId,
        validatedFiles,
        formInput,
        onFailureRefund: res.locals.refundDailyQuota as (() => void) | undefined,
      });

      res.status(202).json({
        jobId: job.jobId,
        status: job.status,
        stage: job.stage,
        messageAr: job.messageAr,
        messageEn: job.messageEn,
      });
    }
  );

  // Start background analysis job directly via multipart upload (for smaller files)
  app.post(
    '/api/ai/analyze-job',
    verifyFirebaseToken,
    aiRateLimiter(30, 10 * 60 * 1000),
    enforceTeacherDailyQuota('ai_op'),
    upload.array('files', 4),
    (req: AuthenticatedRequest, res: Response) => {
      const ownerUid = req.user?.uid;
      if (!ownerUid) {
        res.status(401).json({ error: 'يلزم تسجيل الدخول بحساب معلّم لبدء التحليل.' });
        return;
      }

      const uploadedFiles = (req.files as Express.Multer.File[]) || [];
      let rawMeta: unknown = {};
      if (typeof req.body?.metadata === 'string') {
        try {
          rawMeta = JSON.parse(req.body.metadata);
        } catch {
          res.status(400).json({ error: 'بيانات الدرس المرسلة غير صالحة.' });
          return;
        }
      }

      const metaCheck = analyzeMetadataSchema.safeParse(rawMeta);
      if (!metaCheck.success) {
        res.status(400).json({ error: 'بعض حقول بيانات الدرس غير صالحة أو تتجاوز الحد المسموح.' });
        return;
      }
      const formInput: Partial<NewProjectFormInput> = metaCheck.data;

      if (uploadedFiles.length === 0 && !formInput.rawTextNotes?.trim()) {
        res.status(400).json({ error: 'يرجى رفع ملف درس (PDF أو صور) أو إدخال نص الدرس أولاً.' });
        return;
      }

      const validatedFiles: Array<{ originalname: string; mimetype: string; buffer: Buffer }> = [];
      for (const file of uploadedFiles) {
        const checked = prepareValidatedUploadFile(file.originalname, file.mimetype, file.buffer);
        if (!checked.ok) {
          res.status(400).json({ error: checked.error });
          return;
        }
        validatedFiles.push(checked.file);
      }

      const job = launchBackgroundAnalyzeJob({
        ownerUid,
        validatedFiles,
        formInput,
        onFailureRefund: res.locals.refundDailyQuota as (() => void) | undefined,
      });

      res.status(202).json({
        jobId: job.jobId,
        status: job.status,
        stage: job.stage,
        messageAr: job.messageAr,
        messageEn: job.messageEn,
      });
    }
  );

  // Poll status/result of a background PDF/lesson analysis job (lightweight ~150B JSON GET)
  app.get(
    '/api/ai/analyze-jobs/:jobId',
    verifyFirebaseToken,
    (req: AuthenticatedRequest, res: Response) => {
      pruneExpiredAnalyzeJobs();
      const jobId = typeof req.params.jobId === 'string' ? req.params.jobId : '';
      if (!/^job_[a-f0-9]{16,64}$/.test(jobId)) {
        res.status(400).json({ error: 'معرّف مهمة التحليل غير صالح.' });
        return;
      }

      const job = analyzeJobs.get(jobId);
      if (!job) {
        res.status(404).json({
          error: 'انتهت صلاحية مهمة التحليل أو أعيد تشغيل الخادم. يرجى إعادة المحاولة.',
          code: 'ANALYZE_JOB_NOT_FOUND',
        });
        return;
      }

      if (job.ownerUid !== req.user?.uid) {
        res.status(403).json({ error: 'غير مصرح بالوصول إلى مهمة التحليل هذه.' });
        return;
      }

      res.setHeader('Cache-Control', 'no-store');
      const elapsedSec = Math.max(0, Math.round((Date.now() - job.startedAt) / 1000));

      if (job.status === 'done' && job.result) {
        res.json({
          jobId: job.jobId,
          status: 'done',
          stage: 'done',
          elapsedSec,
          analysis: job.result.analysis,
          tokensUsed: job.result.tokensUsed,
          filesSummary: job.result.filesSummary,
        });
        return;
      }

      if (job.status === 'error') {
        res.json({
          jobId: job.jobId,
          status: 'error',
          stage: 'error',
          elapsedSec,
          error: job.error || 'تعذر تحليل الملف باستخدام الذكاء الاصطناعي.',
          errorStatus: job.errorStatus || 500,
        });
        return;
      }

      res.json({
        jobId: job.jobId,
        status: 'running',
        stage: job.stage,
        elapsedSec,
        messageAr: job.messageAr,
        messageEn: job.messageEn,
      });
    }
  );

  // 2. Generate complete pedagogical package (Lesson Plan + Interactive Lesson + Slides + Question Bank + Audit)
  app.post(
    '/api/ai/generate-package',
    verifyFirebaseToken,
    aiRateLimiter(15, 10 * 60 * 1000),
    enforceTeacherDailyQuota('lesson'),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const parsed = generatePackageSchema.safeParse(req.body);
        if (!parsed.success) {
          console.warn('Generate package validation failed:', parsed.error.issues);
          res.status(400).json({ error: 'حقول طلب توليد الحزمة غير مكتملة أو غير صالحة.' });
          return;
        }

        const startedAt = Date.now();
        const result = await generateFullLessonPackage({
          form: parsed.data.form as NewProjectFormInput,
          analysis: parsed.data.analysis as unknown as SourceAnalysis,
          requestedOutputs: parsed.data.requestedOutputs,
        });
        console.log(
          `[/api/ai/generate-package] OK in ${((Date.now() - startedAt) / 1000).toFixed(1)}s | slides=${result.presentation?.slides?.length ?? 0} | tokens=${result.tokensUsed}`
        );

        res.json(result);
      } catch (err) {
        console.error('Generate package error:', err);
        const mapped = formatAiError(err, 'حدث خطأ أثناء توليد الحزمة التعليمية. يرجى إعادة المحاولة.');
        res.status(mapped.status).json({ error: mapped.message });
      }
    }
  );

  // 2a. Keepalive NDJSON Streaming Package Generation Route — eliminates Cloud Run / mobile proxy idle timeouts
  app.post(
    '/api/ai/generate-package-stream',
    verifyFirebaseToken,
    aiRateLimiter(15, 10 * 60 * 1000),
    enforceTeacherDailyQuota('lesson'),
    async (req: AuthenticatedRequest, res: Response) => {
      const parsed = generatePackageSchema.safeParse(req.body);
      if (!parsed.success) {
        console.warn('Generate package stream validation failed:', parsed.error.issues);
        res.status(400).json({ error: 'حقول طلب توليد الحزمة غير مكتملة أو غير صالحة.' });
        return;
      }

      res.status(200);
      res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('X-Accel-Buffering', 'no');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();

      let closed = false;
      res.on('close', () => {
        if (!res.writableEnded) {
          closed = true;
        }
      });

      const writeLine = (payload: Record<string, unknown>) => {
        if (closed || res.writableEnded) return;
        try {
          res.write(`${JSON.stringify(payload)}\n`);
        } catch {
          closed = true;
        }
      };

      const startedAt = Date.now();
      writeLine({
        type: 'progress',
        stage: 'preparing',
        elapsedSec: 0,
        messageAr: 'جارٍ البدء ببناء خطة التحضير والعرض التقديمي وبنك الأسئلة...',
        messageEn: 'Starting lesson plan, presentation deck, and question bank generation...',
      });

      const heartbeat = setInterval(() => {
        writeLine({
          type: 'progress',
          stage: 'heartbeat',
          elapsedSec: Math.round((Date.now() - startedAt) / 1000),
        });
      }, 2500);

      try {
        const result = await generateFullLessonPackage(
          {
            form: parsed.data.form as NewProjectFormInput,
            analysis: parsed.data.analysis as unknown as SourceAnalysis,
            requestedOutputs: parsed.data.requestedOutputs,
          },
          (evt) => {
            writeLine({
              type: 'progress',
              stage: evt.stage,
              elapsedSec: Math.round((Date.now() - startedAt) / 1000),
              messageAr: evt.messageAr,
              messageEn: evt.messageEn,
            });
          }
        );

        console.log(
          `[/api/ai/generate-package-stream] OK in ${((Date.now() - startedAt) / 1000).toFixed(1)}s | slides=${result.presentation?.slides?.length ?? 0} | tokens=${result.tokensUsed}`
        );

        writeLine({
          type: 'result',
          package: result,
        });
      } catch (err) {
        (res.locals.refundDailyQuota as (() => void) | undefined)?.();
        console.error('Generate package stream error:', err);
        const mapped = formatAiError(
          err,
          'حدث خطأ مؤقت أثناء توليد الحزمة التعليمية. تم حفظ تحليل الدرس ويمكنك إعادة المحاولة فورًا.'
        );
        writeLine({
          type: 'error',
          status: mapped.status,
          error: mapped.message,
        });
      } finally {
        clearInterval(heartbeat);
        if (!res.writableEnded) {
          res.end();
        }
      }
    }
  );

  // 2a-2. Resilient Async Background Package Generation Jobs + Short Polling
  // Eliminates reverse-proxy / mobile NAT drops during 40–120s full lesson package generation
  interface PackageJobRecord {
    jobId: string;
    ownerUid: string;
    status: 'running' | 'done' | 'error';
    stage: string;
    messageAr: string;
    messageEn: string;
    startedAt: number;
    updatedAt: number;
    result?: Awaited<ReturnType<typeof generateFullLessonPackage>>;
    error?: string;
    errorStatus?: number;
  }

  const packageJobs = new Map<string, PackageJobRecord>();
  const PACKAGE_JOB_TTL_MS = 20 * 60 * 1000;
  const MAX_PACKAGE_JOBS = 80;

  const pruneExpiredPackageJobs = () => {
    const now = Date.now();
    for (const [id, job] of packageJobs.entries()) {
      if (now - job.updatedAt > PACKAGE_JOB_TTL_MS) {
        packageJobs.delete(id);
      }
    }
    if (packageJobs.size > MAX_PACKAGE_JOBS) {
      const oldest = Array.from(packageJobs.values()).sort((a, b) => a.updatedAt - b.updatedAt);
      for (const j of oldest.slice(0, packageJobs.size - MAX_PACKAGE_JOBS)) {
        packageJobs.delete(j.jobId);
      }
    }
  };

  app.post(
    '/api/ai/generate-package-job',
    verifyFirebaseToken,
    aiRateLimiter(20, 10 * 60 * 1000),
    enforceTeacherDailyQuota('lesson'),
    (req: AuthenticatedRequest, res: Response) => {
      pruneExpiredPackageJobs();
      const ownerUid = req.user?.uid;
      if (!ownerUid) {
        res.status(401).json({ error: 'يلزم تسجيل الدخول بحساب معلّم لتوليد الحزمة التعليمية.' });
        return;
      }

      const parsed = generatePackageSchema.safeParse(req.body);
      if (!parsed.success) {
        console.warn('Generate package job validation failed:', parsed.error.issues);
        res.status(400).json({ error: 'حقول طلب توليد الحزمة غير مكتملة أو غير صالحة.' });
        return;
      }

      const jobId = `pkg_${crypto.randomBytes(16).toString('hex')}`;
      const now = Date.now();
      const job: PackageJobRecord = {
        jobId,
        ownerUid,
        status: 'running',
        stage: 'preparing',
        messageAr: 'جارٍ البدء ببناء خطة التحضير والعرض التقديمي وبنك الأسئلة...',
        messageEn: 'Starting lesson plan, presentation deck, and question bank generation...',
        startedAt: now,
        updatedAt: now,
      };
      packageJobs.set(jobId, job);

      void (async () => {
        try {
          const result = await generateFullLessonPackage(
            {
              form: parsed.data.form as NewProjectFormInput,
              analysis: parsed.data.analysis as unknown as SourceAnalysis,
              requestedOutputs: parsed.data.requestedOutputs,
            },
            (evt) => {
              job.stage = evt.stage;
              job.messageAr = evt.messageAr;
              job.messageEn = evt.messageEn;
              job.updatedAt = Date.now();
            }
          );

          job.status = 'done';
          job.stage = 'done';
          job.messageAr = 'اكتمل بناء الحزمة التعليمية بنجاح.';
          job.messageEn = 'Lesson package generated successfully.';
          job.updatedAt = Date.now();
          job.result = result;
          console.log(
            `[package-job:${jobId}] OK in ${((Date.now() - job.startedAt) / 1000).toFixed(1)}s | slides=${result.presentation?.slides?.length ?? 0} | tokens=${result.tokensUsed}`
          );
        } catch (err) {
          (res.locals.refundDailyQuota as (() => void) | undefined)?.();
          console.error(`[package-job:${jobId}] error:`, err);
          const mapped = formatAiError(
            err,
            'حدث خطأ مؤقت أثناء توليد الحزمة التعليمية. تم حفظ تحليل الدرس ويمكنك إعادة المحاولة فورًا.'
          );
          job.status = 'error';
          job.stage = 'error';
          job.error = mapped.message;
          job.errorStatus = mapped.status;
          job.updatedAt = Date.now();
        }
      })();

      res.status(202).json({
        jobId: job.jobId,
        status: job.status,
        stage: job.stage,
        messageAr: job.messageAr,
        messageEn: job.messageEn,
      });
    }
  );

  app.get(
    '/api/ai/package-jobs/:jobId',
    verifyFirebaseToken,
    (req: AuthenticatedRequest, res: Response) => {
      pruneExpiredPackageJobs();
      const jobId = typeof req.params.jobId === 'string' ? req.params.jobId : '';
      if (!/^pkg_[a-f0-9]{16,64}$/.test(jobId)) {
        res.status(400).json({ error: 'معرّف مهمة توليد الحزمة غير صالح.' });
        return;
      }

      const job = packageJobs.get(jobId);
      if (!job) {
        res.status(404).json({
          error: 'انتهت صلاحية مهمة التوليد أو أعيد تشغيل الخادم. يرجى إعادة المحاولة.',
          code: 'PACKAGE_JOB_NOT_FOUND',
        });
        return;
      }

      if (job.ownerUid !== req.user?.uid) {
        res.status(403).json({ error: 'غير مصرح بالوصول إلى مهمة التوليد هذه.' });
        return;
      }

      res.setHeader('Cache-Control', 'no-store');
      const elapsedSec = Math.max(0, Math.round((Date.now() - job.startedAt) / 1000));

      if (job.status === 'done' && job.result) {
        res.json({
          jobId: job.jobId,
          status: 'done',
          stage: 'done',
          elapsedSec,
          package: job.result,
        });
        return;
      }

      if (job.status === 'error') {
        res.json({
          jobId: job.jobId,
          status: 'error',
          stage: 'error',
          elapsedSec,
          error: job.error || 'تعذر توليد الحزمة التعليمية.',
          errorStatus: job.errorStatus || 500,
        });
        return;
      }

      res.json({
        jobId: job.jobId,
        status: 'running',
        stage: job.stage,
        elapsedSec,
        messageAr: job.messageAr,
        messageEn: job.messageEn,
      });
    }
  );

  // Modular AI Studio generation routes (presentations, visuals, competitions, games, reels, audio, assistant)
  registerAiStudioRoutes(app, { generatePackageSchema, formatAiError });

  // External open-source icons (Iconify) & title-matched educational photos (Openverse + Wikimedia)
  registerSlideMediaRoutes(app);

  // Modular PPTX & DOCX export routes (owner, active collaborators, and admins)
  registerExportRoutes(app);

  // Multer & Express JSON error handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({ error: 'حجم الملف يتجاوز الحد الأقصى المسموح به (20 ميجابايت).' });
        return;
      }
      if (err.code === 'LIMIT_FILE_COUNT') {
        res.status(400).json({ error: 'يمكن رفع 4 ملفات كحد أقصى في المرة الواحدة.' });
        return;
      }
      if (err.code === 'LIMIT_UNEXPECTED_FILE') {
        res.status(400).json({ error: 'حقل رفع الملفات غير مطابق. يرجى إعادة اختيار الملف والمحاولة مجددًا.' });
        return;
      }
      res.status(400).json({ error: `تعذر استلام الملف من الجهاز (${err.code}). يرجى المحاولة مرة أخرى.` });
      return;
    }
    if (err instanceof Error) {
      res.status(400).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: 'حدث خطأ غير متوقع في الخادم.' });
  });

  // Never allow any unmatched /api/* request to fall through to Vite/SPA index.html (which would return HTTP 200 HTML)
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'نقطة الاتصال المطلوبة غير متوفرة على الخادم.' });
  });

  // Serve Vite dev middleware in development or built dist/ in production
  if (!IS_PROD) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });

    // Vite 8 injects /@vite/client even when hmr/ws are disabled, which attempts
    // a WebSocket connection that fails behind reverse proxies. Provide a clean
    // no-WebSocket client shim that preserves CSS injection and import.meta.hot.
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript; charset=utf-8').send(`
const sheetsMap = new Map();

export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}

export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}

export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}

export function injectQuery(url) {
  return url;
}

export class ErrorOverlay extends HTMLElement {}
`);
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const httpServer = app.listen(PORT, '0.0.0.0', () => {
    console.log(`SMART TEACHER AI server running on http://0.0.0.0:${PORT}`);
  });
  httpServer.requestTimeout = 240_000;
  httpServer.headersTimeout = 245_000;
  httpServer.keepAliveTimeout = 65_000;
}

startServer();
