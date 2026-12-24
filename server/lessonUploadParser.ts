import path from 'path';
import zlib from 'zlib';

// Strict security allowlist for lesson source uploads (explicitly blocks executables)
export const ALLOWED_MIME_TYPES = new Set([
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

export const ALLOWED_EXTENSIONS = new Set([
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

export const BLOCKED_EXECUTABLE_EXTENSIONS = new Set([
  '.exe', '.sh', '.bat', '.cmd', '.com', '.msi', '.dll', '.js', '.mjs', '.cjs',
  '.php', '.py', '.rb', '.pl', '.ps1', '.vbs', '.scr', '.apk', '.dmg', '.bin', '.jar',
  '.html', '.htm', '.svg', '.zip', '.rar', '.7z', '.tar', '.gz',
]);

const HEIF_BRANDS = new Set([
  'heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1', 'heif', 'heim', 'heis', 'hevm', 'hevs',
]);

export function isPlainTextBuffer(buffer: Buffer): boolean {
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
export function detectSafeMimeFromBuffer(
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
export function extractDocxPlainText(buffer: Buffer): string | null {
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

export function normalizeUploadedFilename(rawName: string | undefined, detectedMime: string): string {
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

export function prepareValidatedUploadFile(
  rawName: string | undefined,
  declaredMime: string | undefined,
  buffer: Buffer
):
  | { ok: true; file: { originalname: string; mimetype: string; buffer: Buffer } }
  | { ok: false; error: string } {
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
