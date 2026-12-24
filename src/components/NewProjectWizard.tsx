import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Code2,
  Copy,
  Download,
  FileText,
  HelpCircle,
  Image as ImageIcon,
  Layers,
  Loader2,
  Pause,
  RefreshCw,
  ScanText,
  ShieldAlert,
  Sparkles,
  Target,
  Trash2,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import {
  ALL_LESSON_OUTPUTS,
  type AppLanguage,
  type DesignConfig,
  type LessonProject,
  type NewProjectFormInput,
  type RequestedLessonOutput,
  type SourceAnalysis,
} from '../types/lesson';
import type { WorkspaceTab } from './ProjectWorkspace';
import {
  formatRequestedOutputsSummary,
  LESSON_OUTPUT_OPTIONS,
  resolveInitialTabForOutputs,
} from '../utils/lessonOutputsHelper';
import { LessonOutputsSelector } from './LessonOutputsSelector';
import { DEFAULT_DESIGN_CONFIG, DESIGN_TEMPLATES } from '../data/templates';
import {
  getAutoVaryTemplatesPreference,
  pickNextFreshTemplate,
  recordUsedTemplate,
  setAutoVaryTemplatesPreference,
} from '../services/slideTemplateThemes';
import { PresentationTemplatePicker } from './PresentationTemplatePicker';
import {
  CURRICULUM_STAGES,
  findStageDefinition,
  getGradesForStage,
  inferStageId,
  SEMESTERS_LIST,
} from '../data/curriculumTaxonomy';
import {
  clampLessonDuration,
  LESSON_DURATION_PRESETS,
  MAX_LESSON_DURATION,
  MIN_LESSON_DURATION,
} from '../utils/lessonDurationHelper';
import { getTodayLocalIsoDate } from '../utils/officialPrepHelper';
import {
  apiAnalyzeChunkedSession,
  apiAnalyzeFiles,
  apiGeneratePackage,
  apiUploadFileChunk,
  generateUploadSessionId,
  type AnalyzeProgressUpdate,
  type ChunkedUploadSessionState,
} from '../services/apiClient';
import { useUploadConnectivity } from '../hooks/useUploadConnectivity';
import { ConnectivityMonitor } from './ConnectivityMonitor';
import { inspectPdfQuality, type PdfQualityReport } from '../services/pdfQualityInspector';
import {
  createProjectInCloud,
  generateProjectId,
  incrementAiUsageCount,
  registerProjectAssetInFirestore,
  resolveClientMimeType,
  uploadSourceToFirebaseStorage,
} from '../services/projectService';

interface NewProjectWizardProps {
  lang: AppLanguage;
  userId: string;
  aiUsageCount: number;
  isDemoMode: boolean;
  isOnline: boolean;
  defaultDuration: number;
  onSaveDefaultDuration?: (minutes: number) => Promise<void> | void;
  initialDesignConfig?: DesignConfig;
  initialTemplateName?: string;
  initialMode?: 'quick' | 'detailed';
  initialFiles?: File[];
  initialRawNotes?: string;
  initialRequestedOutputs?: RequestedLessonOutput[];
  onClearTemplate?: () => void;
  onProjectCreated: (project: LessonProject, initialTab?: WorkspaceTab) => void;
  onCancel: () => void;
}

const MAX_FILE_SIZE = 20 * 1024 * 1024;
const MAX_UPLOAD_FILES = 10;
// Custom Blob.slice() chunking parameters: chunks stay strictly <= 1MB (512KB binary ~685KB base64)
// so large lesson files upload reliably over weak school Wi-Fi or 3G mobile networks.
const MAX_UPLOAD_CHUNK_BYTES = 512 * 1024;
const CHUNK_UPLOAD_THRESHOLD_BYTES = 512 * 1024;
const MAX_CHUNK_AUTO_RETRIES = 3;
const FAILED_CHUNKS_STORAGE_KEY = 'smart_teacher_chunk_upload_errors_v1';
const MAX_STORED_FAILED_CHUNKS = 30;

interface SlicedLessonChunk {
  fileIndex: number;
  fileName: string;
  mimeType: string;
  totalBytes: number;
  chunkIndex: number;
  totalChunks: number;
  blob: Blob;
  key: string;
}

type ChunkUploadStatus = 'pending' | 'uploading' | 'retrying' | 'paused' | 'uploaded' | 'failed';

interface ChunkUploadItemState {
  key: string;
  fileIndex: number;
  fileName: string;
  chunkIndex: number;
  totalChunks: number;
  sizeBytes: number;
  percent: number;
  status: ChunkUploadStatus;
  attempts: number;
  errorMessage?: string;
}

interface FailedChunkErrorRecord {
  id: string;
  uploadId: string;
  fingerprint: string;
  chunkKey: string;
  fileIndex: number;
  fileName: string;
  mimeType: string;
  chunkIndex: number;
  totalChunks: number;
  chunkSizeBytes: number;
  totalBytes: number;
  errorMessage: string;
  attempts: number;
  failedAt: string;
}

function loadFailedChunkErrorsFromStorage(): FailedChunkErrorRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(FAILED_CHUNKS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is FailedChunkErrorRecord =>
          Boolean(item) &&
          typeof item.id === 'string' &&
          typeof item.fileName === 'string' &&
          typeof item.chunkIndex === 'number' &&
          typeof item.totalChunks === 'number'
      )
      .slice(0, MAX_STORED_FAILED_CHUNKS);
  } catch {
    return [];
  }
}

function saveFailedChunkErrorsToStorage(records: FailedChunkErrorRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    if (records.length === 0) {
      window.localStorage.removeItem(FAILED_CHUNKS_STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(
      FAILED_CHUNKS_STORAGE_KEY,
      JSON.stringify(records.slice(0, MAX_STORED_FAILED_CHUNKS))
    );
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

function formatChunkBytesLabel(bytes: number): string {
  const safe = Math.max(1, bytes || 0);
  if (safe >= 1024 * 1024) {
    return `${(safe / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${Math.max(1, Math.round(safe / 1024))} KB`;
}

function formatFailedTimestamp(iso: string, isRtl: boolean): string {
  try {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleTimeString(isRtl ? 'ar-EG' : 'en-US', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

/**
 * Splits a File into sequential <= 1MB Blob slices using Blob.prototype.slice()
 * so each chunk can be transmitted, verified, paused, or retried independently.
 */
function sliceFileIntoChunks(
  file: File,
  fileIndex: number,
  chunkSizeBytes = MAX_UPLOAD_CHUNK_BYTES
): SlicedLessonChunk[] {
  const safeChunkSize = Math.min(1024 * 1024, Math.max(64 * 1024, chunkSizeBytes));
  const totalChunks = Math.max(1, Math.ceil(file.size / safeChunkSize));
  const chunks: SlicedLessonChunk[] = [];
  for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
    const start = chunkIndex * safeChunkSize;
    const end = Math.min(file.size, start + safeChunkSize);
    const blob = file.slice(start, end);
    chunks.push({
      fileIndex,
      fileName: file.name || `lesson_${fileIndex + 1}`,
      mimeType: file.type || '',
      totalBytes: file.size,
      chunkIndex,
      totalChunks,
      blob,
      key: `${fileIndex}:${chunkIndex}`,
    });
  }
  return chunks;
}

function readChunkBlobAsBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error('تعذر قراءة جزء الملف من جهازك. يرجى إعادة اختيار الملف.'));
    reader.readAsDataURL(blob);
  });
}

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('تم إلغاء العملية بناءً على طلبك.'));
      return;
    }
    const timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(new Error('تم إلغاء العملية بناءً على طلبك.'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

const FILE_INPUT_ACCEPT =
  'application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/*,text/plain,.pdf,.docx,.png,.jpg,.jpeg,.jfif,.webp,.heic,.heif,.gif,.bmp,.avif,.txt,.md';
const ALLOWED_EXTS = [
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
];
const BLOCKED_EXTS = [
  '.exe', '.sh', '.bat', '.cmd', '.com', '.msi', '.dll', '.js', '.mjs', '.cjs',
  '.php', '.py', '.rb', '.pl', '.ps1', '.vbs', '.scr', '.apk', '.dmg', '.bin', '.jar',
  '.html', '.htm', '.svg', '.zip', '.rar', '.7z',
];

function getFileExt(name: string): string {
  const idx = name.lastIndexOf('.');
  return idx >= 0 ? name.slice(idx).toLowerCase() : '';
}

function isAllowedLessonFile(file: File): boolean {
  const ext = getFileExt(file.name || '');
  if (ext && BLOCKED_EXTS.includes(ext)) return false;
  if (ext && ALLOWED_EXTS.includes(ext)) return true;

  const mime = (file.type || '').toLowerCase().split(';')[0].trim();
  if (
    mime.startsWith('image/') ||
    mime === 'application/pdf' ||
    mime === 'application/x-pdf' ||
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    mime === 'text/plain' ||
    mime === 'text/markdown'
  ) {
    return true;
  }

  // Android Media / Document Pickers sometimes return extensionless files with empty/generic MIME
  if (!ext && (mime === '' || mime === 'application/octet-stream')) {
    return true;
  }

  return false;
}

function ensureCanonicalFileName(file: File): string {
  const rawName = (file.name || '').trim() || `lesson_page_${Date.now()}`;
  const ext = getFileExt(rawName);
  if (ext) return rawName;
  const mime = (file.type || '').toLowerCase();
  if (mime.includes('pdf')) return `${rawName}.pdf`;
  if (mime.includes('wordprocessingml')) return `${rawName}.docx`;
  if (mime.includes('png')) return `${rawName}.png`;
  if (mime.includes('webp')) return `${rawName}.webp`;
  if (mime.includes('heic')) return `${rawName}.heic`;
  if (mime.includes('heif')) return `${rawName}.heif`;
  if (mime.includes('markdown')) return `${rawName}.md`;
  if (mime.startsWith('text/')) return `${rawName}.txt`;
  return `${rawName}.jpg`;
}

// Immediately copies mobile content:// file handles into an immutable RAM buffer.
// Prevents Android Chrome / Samsung WebView ERR_UPLOAD_FILE_CHANGED errors when the teacher
// spends several seconds picking stage/grade before tapping Analyze.
async function materializeFileInMemory(file: File): Promise<File> {
  const canonicalName = ensureCanonicalFileName(file);
  const resolvedType = resolveClientMimeType(canonicalName, file.type);
  try {
    const buffer = await file.arrayBuffer();
    if (buffer.byteLength === 0) {
      throw new Error('EMPTY_MOBILE_FILE');
    }
    return new File([buffer], canonicalName, {
      type: resolvedType,
      lastModified: file.lastModified || Date.now(),
    });
  } catch (err) {
    if (err instanceof Error && err.message === 'EMPTY_MOBILE_FILE') {
      throw err;
    }
    // Fallback to original file if browser blocks eager arrayBuffer
    return file;
  }
}

// Compress & normalize textbook photos (>350KB or mobile formats like HEIC/BMP/GIF/JFIF) to crisp
// 1400px JPEG for fast upload & Arabic OCR. Falls back cleanly from createImageBitmap to <img>
// and is bounded by a 6s timeout so mobile browsers can never hang.
async function optimizeFileForUpload(
  file: File,
  options?: { maxDim?: number; quality?: number }
): Promise<File> {
  const ext = getFileExt(file.name || '');
  const mime = (file.type || '').toLowerCase();
  const isImage =
    mime.startsWith('image/') ||
    ['.jpg', '.jpeg', '.jfif', '.png', '.webp', '.heic', '.heif', '.gif', '.bmp', '.avif'].includes(ext);

  if (!isImage) return file;

  const needsFormatConversion =
    ['.bmp', '.gif', '.avif', '.jfif', '.heic', '.heif'].includes(ext) ||
    ['image/bmp', 'image/x-ms-bmp', 'image/gif', 'image/avif', 'image/jfif', 'image/heic', 'image/heif'].includes(mime);

  const targetMaxDim = options?.maxDim ?? 1280;
  const targetQuality = options?.quality ?? 0.78;

  if (!needsFormatConversion && !options && file.size <= 220 * 1024) return file;

  const compressTask = async (): Promise<File> => {
    let width = 0;
    let height = 0;
    let drawSource: CanvasImageSource | null = null;
    let cleanup: (() => void) | null = null;

    const decodeViaHtmlImage = async (): Promise<void> => {
      const objectUrl = URL.createObjectURL(file);
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error('Image decode failed'));
          el.src = objectUrl;
        });
        width = img.naturalWidth || img.width;
        height = img.naturalHeight || img.height;
        drawSource = img;
        cleanup = () => URL.revokeObjectURL(objectUrl);
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        throw err;
      }
    };

    try {
      let decoded = false;
      if (typeof createImageBitmap === 'function') {
        try {
          const bitmap = await createImageBitmap(file);
          width = bitmap.width;
          height = bitmap.height;
          drawSource = bitmap;
          cleanup = () => bitmap.close();
          decoded = width > 0 && height > 0;
        } catch {
          // Many Android WebViews & Safari versions fail createImageBitmap on camera photos;
          // fall through cleanly to HTMLImageElement decoding below.
          decoded = false;
        }
      }

      if (!decoded) {
        await decodeViaHtmlImage();
      }

      const scale = Math.min(1, targetMaxDim / Math.max(width || 1, height || 1));
      const targetW = Math.max(1, Math.round(width * scale));
      const targetH = Math.max(1, Math.round(height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx || !drawSource) {
        cleanup?.();
        return file;
      }
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.drawImage(drawSource, 0, 0, targetW, targetH);
      cleanup?.();
      cleanup = null;

      const blob = await new Promise<Blob | null>((resolve) => {
        let settled = false;
        const fallbackTimer = setTimeout(() => {
          if (!settled) {
            settled = true;
            resolve(null);
          }
        }, 3500);
        canvas.toBlob(
          (b) => {
            if (!settled) {
              settled = true;
              clearTimeout(fallbackTimer);
              resolve(b);
            }
          },
          'image/jpeg',
          targetQuality
        );
      });
      if (!blob) return file;
      if (!needsFormatConversion && blob.size >= file.size) return file;
      const baseName = (file.name || 'lesson_page').replace(/\.[^.]+$/, '') || 'lesson_page';
      return new File([blob], `${baseName}.jpg`, {
        type: 'image/jpeg',
        lastModified: file.lastModified || Date.now(),
      });
    } catch {
      cleanup?.();
      // If browser cannot decode HEIC natively, return the intact in-memory file
      // so the server detects image/heic via magic bytes and sends it directly to Gemini.
      return file;
    }
  };

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      compressTask(),
      new Promise<File>((resolve) => {
        timer = setTimeout(() => resolve(file), 6000);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const DEFAULT_PDF_SLICE_LIMIT = 10;

interface PdfPageSelection {
  totalPages: number;
  fromPage: number;
  toPage: number;
}

function isPdfFile(file: File): boolean {
  const ext = getFileExt(file.name || '');
  const mime = (file.type || '').toLowerCase();
  return ext === '.pdf' || mime === 'application/pdf' || mime === 'application/x-pdf';
}

function getFileFingerprint(file: File): string {
  return `${file.name}_${file.size}_${file.lastModified}`;
}

async function slicePdfFileRange(
  file: File,
  fromPage: number,
  toPage: number,
  totalPages: number
): Promise<File> {
  if (!isPdfFile(file)) return file;
  const safeFrom = Math.max(1, Math.min(totalPages, Math.floor(fromPage)));
  const safeTo = Math.max(safeFrom, Math.min(totalPages, Math.floor(toPage)));
  if (safeFrom === 1 && safeTo >= totalPages) return file;

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      (async () => {
        const { PDFDocument } = await import('pdf-lib');
        const srcBytes = await file.arrayBuffer();
        const srcDoc = await PDFDocument.load(srcBytes, {
          ignoreEncryption: true,
          updateMetadata: false,
        });
        const actualCount = srcDoc.getPageCount();
        const startIdx = Math.max(0, Math.min(actualCount - 1, safeFrom - 1));
        const endIdx = Math.max(startIdx, Math.min(actualCount - 1, safeTo - 1));
        if (startIdx === 0 && endIdx === actualCount - 1) return file;

        const outDoc = await PDFDocument.create();
        const indices: number[] = [];
        for (let i = startIdx; i <= endIdx; i++) indices.push(i);
        const copied = await outDoc.copyPages(srcDoc, indices);
        copied.forEach((p) => outDoc.addPage(p));
        const slicedBytes = await outDoc.save({ useObjectStreams: true });
        const baseName = (file.name || 'lesson').replace(/\.pdf$/i, '') || 'lesson';
        const slicedBuffer = slicedBytes.buffer.slice(
          slicedBytes.byteOffset,
          slicedBytes.byteOffset + slicedBytes.byteLength
        ) as ArrayBuffer;
        return new File([slicedBuffer], `${baseName}_p${startIdx + 1}-${endIdx + 1}.pdf`, {
          type: 'application/pdf',
          lastModified: file.lastModified || Date.now(),
        });
      })(),
      new Promise<File>((resolve) => {
        timer = setTimeout(() => resolve(file), 8000);
      }),
    ]);
  } catch {
    return file;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// Background upload of the source file to Firebase Storage + Firestore asset index.
// Never blocks opening the newly generated lesson workspace.
function uploadSourceInBackground(uid: string, projectId: string, file: File | undefined) {
  if (!file) return;
  void (async () => {
    try {
      const uploaded = await Promise.race([
        uploadSourceToFirebaseStorage(uid, projectId, file),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 15_000)),
      ]);
      if (!uploaded) return;
      await registerProjectAssetInFirestore(uid, projectId, {
        kind: 'source',
        fileName: uploaded.fileName,
        mimeType: uploaded.mimeType,
        sizeBytes: uploaded.sizeBytes,
        storagePath: uploaded.storagePath,
        downloadUrl: uploaded.downloadUrl,
      });
    } catch {
      // Non-blocking background upload
    }
  })();
}

// Persists a newly generated project to Cloud Firestore with a 12s bound so slow mobile
// Firestore long-polling ACKs or unverified-email permission errors can never trap the teacher
// on an endless spinner or discard their freshly generated lesson.
async function saveNewProjectResiliently(project: LessonProject): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      createProjectInCloud(project),
      new Promise<'timeout'>((resolve) => {
        timer = setTimeout(() => resolve('timeout'), 12_000);
      }),
    ]);
  } catch (err) {
    // Error is already logged and surfaced via errorService in createProjectInCloud;
    // keep the freshly generated lesson accessible in the workspace so nothing is lost.
    console.warn('Cloud save fallback triggered; opening generated lesson in workspace:', err);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export const NewProjectWizard: React.FC<NewProjectWizardProps> = ({
  lang,
  userId,
  aiUsageCount,
  isDemoMode,
  isOnline,
  defaultDuration,
  onSaveDefaultDuration,
  initialDesignConfig,
  initialTemplateName,
  initialMode = 'detailed',
  initialFiles,
  initialRawNotes,
  initialRequestedOutputs,
  onClearTemplate,
  onProjectCreated,
  onCancel,
}) => {
  const isRtl = lang === 'ar';
  const [wizardMode, setWizardMode] = useState<'quick' | 'detailed'>(initialMode);
  const [step, setStep] = useState<'input' | 'review'>('input');
  const [requestedOutputs, setRequestedOutputs] = useState<RequestedLessonOutput[]>(() =>
    initialRequestedOutputs && initialRequestedOutputs.length > 0
      ? initialRequestedOutputs
      : [...ALL_LESSON_OUTPUTS]
  );
  const [files, setFiles] = useState<File[]>(() => {
    if (!initialFiles || initialFiles.length === 0) return [];
    return initialFiles.filter((file) => isAllowedLessonFile(file) && file.size > 0 && file.size <= MAX_FILE_SIZE);
  });
  const [preparingFiles, setPreparingFiles] = useState(false);
  const [filePreviews, setFilePreviews] = useState<Record<string, string>>({});
  const [pdfPageMeta, setPdfPageMeta] = useState<Record<string, PdfPageSelection>>({});
  const [pdfQualityMap, setPdfQualityMap] = useState<Record<string, PdfQualityReport>>({});
  const [inspectingPdfMap, setInspectingPdfMap] = useState<Record<string, boolean>>({});
  const [lowQualityModalAction, setLowQualityModalAction] = useState<'quick' | 'detailed' | null>(null);
  const acknowledgedLowQualityRef = useRef<string>('');
  const [customDuration, setCustomDuration] = useState(false);
  const [durationDraftInput, setDurationDraftInput] = useState<string>(String(clampLessonDuration(defaultDuration, 35)));
  const durationTouchedByUserRef = useRef(false);
  const [savingDefaultDuration, setSavingDefaultDuration] = useState(false);
  const [savedDefaultDurationFeedback, setSavedDefaultDurationFeedback] = useState<number | null>(null);
  const [autoVaryTemplate, setAutoVaryTemplate] = useState<boolean>(() => getAutoVaryTemplatesPreference());
  const [selectedDesignConfig, setSelectedDesignConfig] = useState<DesignConfig>(() => {
    if (initialDesignConfig) return initialDesignConfig;
    return getAutoVaryTemplatesPreference()
      ? pickNextFreshTemplate().config
      : DEFAULT_DESIGN_CONFIG;
  });

  useEffect(() => {
    if (initialDesignConfig) {
      setSelectedDesignConfig(initialDesignConfig);
    }
  }, [initialDesignConfig]);

  const activeTemplatePreset =
    DESIGN_TEMPLATES.find((t) => t.id === selectedDesignConfig.templateId) || DESIGN_TEMPLATES[0];

  const handleToggleAutoVaryTemplate = (enabled: boolean) => {
    setAutoVaryTemplate(enabled);
    setAutoVaryTemplatesPreference(enabled);
    if (enabled) {
      setSelectedDesignConfig(pickNextFreshTemplate([selectedDesignConfig.templateId]).config);
    }
  };

  // Build lightweight thumbnail previews for uploaded textbook images & clean up object URLs
  useEffect(() => {
    const nextUrls: Record<string, string> = {};
    const created: string[] = [];
    files.forEach((f, idx) => {
      const key = `${f.name}_${f.size}_${idx}`;
      const mime = (f.type || '').toLowerCase();
      const ext = getFileExt(f.name || '');
      const isPreviewableImg =
        mime.startsWith('image/') ||
        ['.jpg', '.jpeg', '.jfif', '.png', '.webp', '.gif', '.bmp'].includes(ext);
      if (isPreviewableImg && !ext.endsWith('.heic') && !ext.endsWith('.heif')) {
        try {
          const url = URL.createObjectURL(f);
          nextUrls[key] = url;
          created.push(url);
        } catch {
          // ignore
        }
      }
    });
    setFilePreviews(nextUrls);
    return () => {
      created.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [files]);

  // Automatically inspect attached PDF files for page count, embedded-image resolution (DPI),
  // blur/sharpness, and contrast before processing starts.
  useEffect(() => {
    const pdfsToInspect = files.filter((f) => isPdfFile(f) && !pdfQualityMap[getFileFingerprint(f)]);
    if (pdfsToInspect.length === 0) return;
    let cancelled = false;
    const fps = pdfsToInspect.map((f) => getFileFingerprint(f));
    setInspectingPdfMap((prev) => {
      const next = { ...prev };
      fps.forEach((fp) => {
        next[fp] = true;
      });
      return next;
    });
    void (async () => {
      const pageUpdates: Record<string, PdfPageSelection> = {};
      const qualityUpdates: Record<string, PdfQualityReport> = {};
      for (const f of pdfsToInspect) {
        const fp = getFileFingerprint(f);
        const report = await inspectPdfQuality(f);
        if (cancelled) return;
        if (report) {
          qualityUpdates[fp] = report;
          if (report.totalPages > 1) {
            pageUpdates[fp] = {
              totalPages: report.totalPages,
              fromPage: 1,
              toPage: Math.min(report.totalPages, DEFAULT_PDF_SLICE_LIMIT),
            };
          }
        }
      }
      if (!cancelled) {
        if (Object.keys(pageUpdates).length > 0) {
          setPdfPageMeta((prev) => ({ ...prev, ...pageUpdates }));
        }
        if (Object.keys(qualityUpdates).length > 0) {
          setPdfQualityMap((prev) => ({ ...prev, ...qualityUpdates }));
        }
        setInspectingPdfMap((prev) => {
          const next = { ...prev };
          fps.forEach((fp) => {
            delete next[fp];
          });
          return next;
        });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [files, pdfQualityMap]);

  useEffect(() => {
    if (!initialFiles || initialFiles.length === 0) return;
    let cancelled = false;
    const valid = initialFiles.filter(
      (file) => isAllowedLessonFile(file) && file.size > 0 && file.size <= MAX_FILE_SIZE
    );
    if (valid.length === 0) return;
    void (async () => {
      setPreparingFiles(true);
      try {
        const prepared = await Promise.all(
          valid.slice(0, MAX_UPLOAD_FILES).map(async (f) => optimizeFileForUpload(await materializeFileInMemory(f)))
        );
        if (!cancelled && prepared.length > 0) {
          setFiles(prepared);
        }
      } finally {
        if (!cancelled) setPreparingFiles(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [initialFiles]);

  const [form, setForm] = useState<NewProjectFormInput>({
    title: '',
    subject: '',
    stage: '',
    grade: '',
    semester: '',
    durationMinutes: defaultDuration || 35,
    studentLevel: isRtl ? 'متوسط' : 'Intermediate',
    language: lang,
    lessonType: '',
    requestedSlides: 18,
    interactivityLevel: isRtl ? 'عالي' : 'High',
    teachingStyle: isRtl ? 'التعلم النشط والنهج البنائي' : 'Active Learning & Constructivist Inquiry',
    rawTextNotes: initialRawNotes || '',
  });

  useEffect(() => {
    if (!durationTouchedByUserRef.current && defaultDuration) {
      const safe = clampLessonDuration(defaultDuration, 35);
      setForm((prev) => (prev.durationMinutes === safe ? prev : { ...prev, durationMinutes: safe }));
      setDurationDraftInput(String(safe));
    }
  }, [defaultDuration]);

  const applyWizardDuration = (minutes: number) => {
    const safe = clampLessonDuration(minutes, defaultDuration || 35);
    durationTouchedByUserRef.current = true;
    setForm((prev) => ({ ...prev, durationMinutes: safe }));
    setDurationDraftInput(String(safe));
    setSavedDefaultDurationFeedback(null);
  };

  const handleSaveAsTeacherDefault = async () => {
    if (!onSaveDefaultDuration) return;
    const safe = clampLessonDuration(durationDraftInput || form.durationMinutes, defaultDuration || 35);
    applyWizardDuration(safe);
    setSavingDefaultDuration(true);
    try {
      await onSaveDefaultDuration(safe);
      setSavedDefaultDurationFeedback(safe);
    } finally {
      setSavingDefaultDuration(false);
    }
  };

  useEffect(() => {
    if (initialRawNotes && initialRawNotes.trim()) {
      setForm((prev) => ({
        ...prev,
        rawTextNotes: initialRawNotes,
      }));
    }
  }, [initialRawNotes]);

  const [analysis, setAnalysis] = useState<SourceAnalysis | null>(null);
  const [quickAnalysisKey, setQuickAnalysisKey] = useState<string>('');
  const [loadingStage, setLoadingStage] = useState<'idle' | 'analyzing' | 'generating' | 'saving'>('idle');
  const [liveProgressMsg, setLiveProgressMsg] = useState<string>('');
  const [chunkProgress, setChunkProgress] = useState<{
    uploadedChunks: number;
    totalChunks: number;
    percent: number;
  } | null>(null);
  const [chunkItems, setChunkItems] = useState<ChunkUploadItemState[]>([]);
  const [failedChunkLogs, setFailedChunkLogs] = useState<FailedChunkErrorRecord[]>(() =>
    loadFailedChunkErrorsFromStorage()
  );
  const [retryingChunkIds, setRetryingChunkIds] = useState<Record<string, boolean>>({});
  const [isChunkUploading, setIsChunkUploading] = useState(false);
  const [isUploadPaused, setIsUploadPaused] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [error, setError] = useState('');
  const [tokensReport, setTokensReport] = useState<number>(0);
  const [showJsonInspector, setShowJsonInspector] = useState(false);
  const [copiedJson, setCopiedJson] = useState(false);
  const activeAbortRef = useRef<AbortController | null>(null);
  const errorAlertRef = useRef<HTMLDivElement | null>(null);
  const uploadPausedRef = useRef(false);
  const resumeResolversRef = useRef<Array<() => void>>([]);
  const preparedChunksRef = useRef<Map<string, SlicedLessonChunk>>(new Map());
  const preparedFingerprintRef = useRef<string>('');
  const preparedFilesCacheRef = useRef<{ sourceKey: string; prepared: File[] } | null>(null);
  const chunkSessionRef = useRef<ChunkedUploadSessionState>({
    uploadId: '',
    fingerprint: '',
    uploadedChunks: new Set<string>(),
  });
  const connectivity = useUploadConnectivity(isOnline, loadingStage !== 'idle');

  const totalFilesBytes = files.reduce((sum, f) => sum + (f.size || 0), 0);
  const hasLargeFiles = totalFilesBytes >= CHUNK_UPLOAD_THRESHOLD_BYTES;
  const totalChunksEstimate = files.reduce(
    (sum, f) => sum + Math.max(1, Math.ceil((f.size || 0) / MAX_UPLOAD_CHUNK_BYTES)),
    0
  );
  const currentFilesSig = files.map((f) => `${f.name}:${f.size}:${f.lastModified}`).join('|');
  const resumableChunksCount =
    chunkSessionRef.current.fingerprint === currentFilesSig ||
    (preparedFingerprintRef.current !== '' && chunkSessionRef.current.fingerprint === preparedFingerprintRef.current)
      ? chunkSessionRef.current.uploadedChunks.size
      : 0;

  const updateChunkItem = (chunkKey: string, patch: Partial<ChunkUploadItemState>) => {
    setChunkItems((prev) =>
      prev.map((item) => (item.key === chunkKey ? { ...item, ...patch } : item))
    );
  };

  const persistFailedChunkRecord = (record: FailedChunkErrorRecord) => {
    setFailedChunkLogs((prev) => {
      const filtered = prev.filter(
        (item) =>
          item.id !== record.id &&
          !(item.fileName === record.fileName && item.chunkIndex === record.chunkIndex && item.uploadId === record.uploadId)
      );
      const next = [record, ...filtered].slice(0, MAX_STORED_FAILED_CHUNKS);
      saveFailedChunkErrorsToStorage(next);
      return next;
    });
  };

  const removeFailedChunkRecord = (matcher: {
    id?: string;
    uploadId?: string;
    fileName?: string;
    chunkIndex?: number;
    chunkKey?: string;
  }) => {
    setFailedChunkLogs((prev) => {
      const next = prev.filter((item) => {
        if (matcher.id && item.id === matcher.id) return false;
        if (
          matcher.uploadId &&
          !matcher.chunkKey &&
          matcher.chunkIndex === undefined &&
          item.uploadId === matcher.uploadId
        ) {
          return false;
        }
        if (
          matcher.fileName !== undefined &&
          matcher.chunkIndex !== undefined &&
          item.fileName === matcher.fileName &&
          item.chunkIndex === matcher.chunkIndex
        ) {
          return false;
        }
        if (matcher.chunkKey && matcher.uploadId && item.chunkKey === matcher.chunkKey && item.uploadId === matcher.uploadId) {
          return false;
        }
        return true;
      });
      if (next.length !== prev.length) {
        saveFailedChunkErrorsToStorage(next);
      }
      return next;
    });
  };

  const handleClearFailedChunkLogs = () => {
    setFailedChunkLogs([]);
    saveFailedChunkErrorsToStorage([]);
  };

  const flushResumeWaiters = () => {
    const waiters = resumeResolversRef.current.splice(0, resumeResolversRef.current.length);
    waiters.forEach((resolve) => resolve());
  };

  const handlePauseUpload = () => {
    uploadPausedRef.current = true;
    setIsUploadPaused(true);
    setChunkItems((prev) =>
      prev.map((item) =>
        item.status === 'uploading' || item.status === 'retrying'
          ? { ...item, status: 'paused' }
          : item
      )
    );
    setLiveProgressMsg(
      isRtl
        ? 'تم إيقاف رفع الأجزاء مؤقتًا. اضغط «استئناف الرفع» من مراقب الاتصال للمتابعة.'
        : 'Chunked upload paused. Tap Resume Upload in the Connectivity Monitor to continue.'
    );
  };

  const handleResumeUpload = () => {
    uploadPausedRef.current = false;
    setIsUploadPaused(false);
    flushResumeWaiters();
    void connectivity.recheck();
  };

  const waitIfUploadPaused = (signal: AbortSignal): Promise<void> => {
    if (!uploadPausedRef.current) return Promise.resolve();
    return new Promise<void>((resolve, reject) => {
      if (signal.aborted) {
        reject(new Error('تم إلغاء العملية بناءً على طلبك.'));
        return;
      }
      const onAbort = () => {
        reject(new Error('تم إلغاء العملية بناءً على طلبك.'));
      };
      const onResume = () => {
        signal.removeEventListener('abort', onAbort);
        resolve();
      };
      signal.addEventListener('abort', onAbort, { once: true });
      resumeResolversRef.current.push(onResume);
    });
  };

  useEffect(() => {
    if (files.length === 0 && loadingStage === 'idle') {
      setChunkItems([]);
      preparedChunksRef.current.clear();
      preparedFingerprintRef.current = '';
      preparedFilesCacheRef.current = null;
    }
  }, [files.length, loadingStage]);

  useEffect(() => {
    if (error && errorAlertRef.current) {
      errorAlertRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [error]);

  useEffect(() => {
    if (loadingStage === 'idle') {
      setElapsedSec(0);
      setChunkProgress(null);
      setIsChunkUploading(false);
      uploadPausedRef.current = false;
      setIsUploadPaused(false);
      flushResumeWaiters();
      return;
    }
    setElapsedSec(0);
    const interval = setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [loadingStage]);

  useEffect(() => {
    return () => {
      uploadPausedRef.current = false;
      flushResumeWaiters();
      activeAbortRef.current?.abort();
    };
  }, []);

  const handleCancelActiveRequest = () => {
    uploadPausedRef.current = false;
    setIsUploadPaused(false);
    setIsChunkUploading(false);
    flushResumeWaiters();
    activeAbortRef.current?.abort();
    activeAbortRef.current = null;
    setLoadingStage('idle');
    setLiveProgressMsg('');
    setChunkProgress(null);
    setError(
      isRtl
        ? 'تم إيقاف العملية. يمكنك تعديل الملف أو نطاق الصفحات وإعادة المحاولة فورًا.'
        : 'Operation cancelled. You can adjust your file or page range and try again.'
    );
  };

  const updatePdfPageSelection = (file: File, field: 'fromPage' | 'toPage', rawValue: string) => {
    const fp = getFileFingerprint(file);
    const parsed = parseInt(rawValue, 10);
    setPdfPageMeta((prev) => {
      const current = prev[fp];
      if (!current) return prev;
      if (Number.isNaN(parsed)) return prev;
      const clamped = Math.max(1, Math.min(current.totalPages, parsed));
      if (field === 'fromPage') {
        return {
          ...prev,
          [fp]: {
            ...current,
            fromPage: clamped,
            toPage: Math.max(clamped, current.toPage),
          },
        };
      }
      return {
        ...prev,
        [fp]: {
          ...current,
          fromPage: Math.min(current.fromPage, clamped),
          toPage: clamped,
        },
      };
    });
  };

  const prepareFilesForAnalysis = async (sourceFiles: File[]): Promise<File[]> => {
    const sourceKey = buildSourceFingerprint(sourceFiles, '');
    if (preparedFilesCacheRef.current && preparedFilesCacheRef.current.sourceKey === sourceKey) {
      return preparedFilesCacheRef.current.prepared;
    }
    const out: File[] = [];
    for (const f of sourceFiles) {
      if (isPdfFile(f)) {
        const meta = pdfPageMeta[getFileFingerprint(f)];
        if (meta && (meta.fromPage > 1 || meta.toPage < meta.totalPages)) {
          setLiveProgressMsg(
            isRtl
              ? `جارٍ قصّ الصفحات المختارة (${meta.fromPage} إلى ${meta.toPage}) لتسريع الرفع والتحليل...`
              : `Trimming selected PDF pages (${meta.fromPage}–${meta.toPage}) for faster upload...`
          );
          const sliced = await slicePdfFileRange(f, meta.fromPage, meta.toPage, meta.totalPages);
          out.push(sliced);
          continue;
        }
      }
      out.push(await optimizeFileForUpload(f));
    }
    preparedFilesCacheRef.current = { sourceKey, prepared: out };
    return out;
  };

  const handleAnalyzeProgress = (update: AnalyzeProgressUpdate) => {
    const msg = isRtl ? update.messageAr : update.messageEn;
    if (msg) setLiveProgressMsg(msg);
    if (update.chunked && typeof update.totalChunks === 'number' && update.totalChunks > 0) {
      setChunkProgress({
        uploadedChunks: update.uploadedChunks ?? 0,
        totalChunks: update.totalChunks,
        percent: update.uploadPercent ?? 0,
      });
    } else if (update.stage && update.stage !== 'uploading_chunks' && update.stage !== 'heartbeat') {
      setChunkProgress(null);
    }
  };

  const buildSourceFingerprint = (list: File[], notes: string | undefined) => {
    const fileSig = list
      .map((f) => {
        const fp = getFileFingerprint(f);
        const meta = pdfPageMeta[fp];
        const pageTag = meta ? `:p${meta.fromPage}-${meta.toPage}` : '';
        return `${f.name}:${f.size}:${f.lastModified}${pageTag}`;
      })
      .join('|');
    return `${fileSig}::${(notes || '').trim().slice(0, 400)}`;
  };

  const resolveStageLabelForGrade = (gradeVal: string, currentStage: string): string => {
    if (currentStage.trim()) return currentStage;
    const inferredId = inferStageId('', gradeVal);
    if (inferredId === 'other') return currentStage;
    const def = findStageDefinition(inferredId);
    return def ? (isRtl ? def.labelAr : def.labelEn) : currentStage;
  };

  const formatWizardError = (err: unknown, fallbackAr: string, fallbackEn: string): string => {
    if (!(err instanceof Error)) return isRtl ? fallbackAr : fallbackEn;
    const raw = err.message || '';
    if (raw.startsWith('{') && raw.includes('"operationType"')) {
      try {
        const parsed = JSON.parse(raw) as { error?: string; authInfo?: { emailVerified?: boolean } };
        if (parsed.authInfo?.emailVerified === false) {
          return isRtl
            ? 'تم توليد الدرس بنجاح، لكن الحفظ السحابي يتطلب تفعيل البريد الإلكتروني لحسابك أولاً من إعدادات الحساب.'
            : 'Lesson generated, but cloud saving requires verifying your account email first.';
        }
        if ((parsed.error || '').toLowerCase().includes('permission')) {
          return isRtl
            ? 'تعذر حفظ المشروع في السحابة بسبب صلاحيات الحساب. يرجى التأكد من تفعيل البريد الإلكتروني وإعادة تسجيل الدخول.'
            : 'Unable to save project due to account permissions. Please verify your email and sign in again.';
        }
      } catch {
        // fall through
      }
    }
    return raw || (isRtl ? fallbackAr : fallbackEn);
  };

  const handleCopyJson = async () => {
    if (!analysis) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(analysis, null, 2));
      setCopiedJson(true);
      setTimeout(() => setCopiedJson(false), 2000);
    } catch {
      // Ignore clipboard error in restricted frames
    }
  };

  const handleDownloadJson = () => {
    if (!analysis) return;
    const blob = new Blob([JSON.stringify(analysis, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeName = (form.title || analysis.suggestedTitle || 'lesson-analysis')
      .replace(/[^\w\u0600-\u06FF-]+/g, '_')
      .slice(0, 60);
    a.href = url;
    a.download = `${safeName}_analysis.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleFilesSelected = async (incoming: FileList | File[] | null) => {
    if (!incoming || incoming.length === 0) return;
    setError('');
    setPreparingFiles(true);
    try {
      const list = Array.isArray(incoming) ? incoming : Array.from(incoming);
      const valid: File[] = [];
      for (const f of list) {
        if (!isAllowedLessonFile(f)) {
          setError(
            isRtl
              ? `تم رفض الملف (${f.name || 'ملف غير معروف'}): يُسمح بملفات PDF وWord (.docx) وصور صفحات الكتاب (JPG/PNG/WEBP/HEIC) والنصوص.`
              : `Rejected (${f.name || 'file'}): Only PDF, Word (.docx), images (JPG/PNG/WEBP/HEIC), TXT, and MD are allowed.`
          );
          continue;
        }
        if (f.size === 0) {
          setError(
            isRtl
              ? `تعذر قراءة الملف (${f.name || 'الملف'}) من ذاكرة الهاتف. إذا كان الملف محفوظًا في السحابة (Google Drive / iCloud)، يرجى تنزيله إلى الهاتف أولاً ثم إعادة اختياره.`
              : `Could not read (${f.name || 'file'}) from device storage. If stored in cloud drive, download it locally first.`
          );
          continue;
        }
        if (f.size > MAX_FILE_SIZE) {
          setError(
            isRtl
              ? `حجم الملف (${f.name}) يتجاوز الحد الأقصى المسموح به (20 ميجابايت).`
              : `File (${f.name}) exceeds the 20MB limit.`
          );
          continue;
        }
        try {
          // Immediately copy into memory and normalize mobile camera photos so Android/iOS
          // never invalidates the content:// handle before the teacher clicks Analyze.
          const materialized = await materializeFileInMemory(f);
          const optimized = await optimizeFileForUpload(materialized);
          valid.push(optimized);
        } catch (readErr) {
          setError(
            readErr instanceof Error && readErr.message === 'EMPTY_MOBILE_FILE'
              ? isRtl
                ? `تعذر قراءة بيانات الملف (${f.name}) من الهاتف. يرجى تنزيله إلى جهازك أو التقاط صورة مباشرة بالكاميرا.`
                : `Could not read file bytes (${f.name}) from your phone. Download it locally or use Camera Capture.`
              : isRtl
              ? `تعذر تجهيز الملف (${f.name}) للرفع. يرجى اختياره مجددًا أو التقاط صورة مباشرة.`
              : `Could not prepare (${f.name}) for upload. Please re-select it or take a photo directly.`
          );
        }
      }
      if (valid.length > 0) {
        const combined = [...files, ...valid];
        if (combined.length > MAX_UPLOAD_FILES) {
          setError(
            isRtl
              ? `الحد الأقصى المسموح به هو ${MAX_UPLOAD_FILES} صور أو ملفات دفعة واحدة — تم اعتماد أول ${MAX_UPLOAD_FILES} ملفات.`
              : `Maximum ${MAX_UPLOAD_FILES} images/files allowed at once — kept the first ${MAX_UPLOAD_FILES} files.`
          );
        }
        // Adaptive tightening if multiple textbook photos exceed a 3.5MB mobile payload budget
        const merged = combined.slice(0, MAX_UPLOAD_FILES);
        const totalSize = merged.reduce((sum, item) => sum + item.size, 0);
        if (totalSize > 3.5 * 1024 * 1024) {
          const tightened = await Promise.all(
            merged.map((item) => optimizeFileForUpload(item, { maxDim: 1080, quality: 0.72 }))
          );
          setFiles(tightened);
        } else {
          setFiles(merged);
        }
      }
    } finally {
      setPreparingFiles(false);
    }
  };

  // Allow teachers to paste screenshots or copied textbook photos directly (mobile & desktop)
  const handlePasteUpload = (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items || items.length === 0) return;
    const pastedFiles: File[] = [];
    for (const item of Array.from(items)) {
      if (item.kind === 'file') {
        const f = item.getAsFile();
        if (f) pastedFiles.push(f);
      }
    }
    if (pastedFiles.length > 0) {
      e.preventDefault();
      void handleFilesSelected(pastedFiles);
    }
  };

  /**
   * Resolves a SlicedLessonChunk either from the active in-memory prepared slice cache
   * or by re-slicing the matching currently attached file (supports post-refresh individual retries).
   */
  const resolveSlicedChunkForRetry = (target: {
    chunkKey: string;
    fileIndex: number;
    fileName: string;
    chunkIndex: number;
  }): SlicedLessonChunk | null => {
    const cached = preparedChunksRef.current.get(target.chunkKey);
    if (cached && cached.fileName === target.fileName && cached.chunkIndex === target.chunkIndex) {
      return cached;
    }
    const matchedFileIdx = files.findIndex(
      (f, idx) =>
        f.name === target.fileName ||
        (idx === target.fileIndex && f.name.replace(/\.[^.]+$/, '') === target.fileName.replace(/\.[^.]+$/, ''))
    );
    if (matchedFileIdx < 0) return null;
    const matchedFile = files[matchedFileIdx];
    const slices = sliceFileIntoChunks(matchedFile, matchedFileIdx, MAX_UPLOAD_CHUNK_BYTES);
    return slices[target.chunkIndex] || null;
  };

  /**
   * Individually retries uploading a single failed chunk (from either the live chunk list
   * or the localStorage failed-chunks log) without re-uploading already-completed chunks.
   */
  const handleRetrySingleChunk = async (
    target: FailedChunkErrorRecord | ChunkUploadItemState
  ) => {
    if (loadingStage !== 'idle') return;
    const retryKey = 'id' in target ? target.id : target.key;
    if (retryingChunkIds[retryKey]) return;

    if (isDemoMode) {
      setError(
        isRtl
          ? 'يرجى تسجيل الدخول بحساب معلم أولاً لإعادة رفع الأجزاء إلى الخادم.'
          : 'Please sign in with a teacher account first to retry uploading chunks.'
      );
      return;
    }
    if (!isOnline) {
      setError(
        isRtl
          ? 'لا يوجد اتصال نشط بالإنترنت حاليًا. تحقق من الشبكة ثم أعد المحاولة.'
          : 'No active internet connection. Check your network and try again.'
      );
      return;
    }

    const chunkKey = 'chunkKey' in target ? target.chunkKey : target.key;
    const sliced = resolveSlicedChunkForRetry({
      chunkKey,
      fileIndex: target.fileIndex,
      fileName: target.fileName,
      chunkIndex: target.chunkIndex,
    });

    if (!sliced) {
      setError(
        isRtl
          ? `تعذر العثور على الملف «${target.fileName}» في القائمة الحالية. يرجى إعادة اختيار الملف ثم إعادة محاولة رفع الجزء ${target.chunkIndex + 1}.`
          : `File "${target.fileName}" is not currently attached. Re-select the file to retry chunk ${target.chunkIndex + 1}.`
      );
      return;
    }

    // Reuse existing session ID when available so the retried chunk joins the same server session
    const preferredUploadId =
      ('uploadId' in target && target.uploadId) ||
      chunkSessionRef.current.uploadId ||
      generateUploadSessionId();
    if (!chunkSessionRef.current.uploadId) {
      chunkSessionRef.current.uploadId = preferredUploadId;
      chunkSessionRef.current.fingerprint =
        preparedFingerprintRef.current || currentFilesSig;
    }
    const activeUploadId = chunkSessionRef.current.uploadId;

    setError('');
    setRetryingChunkIds((prev) => ({ ...prev, [retryKey]: true }));

    // Ensure the retried chunk is visible in the live chunk progress list
    setChunkItems((prev) => {
      const exists = prev.some((item) => item.key === sliced.key);
      if (exists) {
        return prev.map((item) =>
          item.key === sliced.key
            ? { ...item, status: 'retrying', percent: 5, errorMessage: undefined }
            : item
        );
      }
      return [
        ...prev,
        {
          key: sliced.key,
          fileIndex: sliced.fileIndex,
          fileName: sliced.fileName,
          chunkIndex: sliced.chunkIndex,
          totalChunks: sliced.totalChunks,
          sizeBytes: sliced.blob.size,
          percent: 5,
          status: 'retrying',
          attempts: target.attempts + 1,
        },
      ];
    });

    try {
      const chunkBase64 = await readChunkBlobAsBase64(sliced.blob);
      await apiUploadFileChunk(
        {
          uploadId: activeUploadId,
          fileIndex: sliced.fileIndex,
          fileName: sliced.fileName,
          mimeType: sliced.mimeType,
          chunkIndex: sliced.chunkIndex,
          totalChunks: sliced.totalChunks,
          totalBytes: sliced.totalBytes,
          chunkBase64,
        },
        {
          timeoutMs: 28_000,
          onUploadProgress: (pct) => {
            updateChunkItem(sliced.key, { percent: pct, status: 'retrying' });
          },
        }
      );

      chunkSessionRef.current.uploadedChunks.add(sliced.key);
      preparedChunksRef.current.set(sliced.key, sliced);
      updateChunkItem(sliced.key, {
        status: 'uploaded',
        percent: 100,
        errorMessage: undefined,
      });
      removeFailedChunkRecord({
        id: 'id' in target ? target.id : undefined,
        fileName: sliced.fileName,
        chunkIndex: sliced.chunkIndex,
      });
      setLiveProgressMsg(
        isRtl
          ? `تمت إعادة رفع الجزء ${sliced.chunkIndex + 1} من ${sliced.totalChunks} (${sliced.fileName}) بنجاح.`
          : `Successfully re-uploaded chunk ${sliced.chunkIndex + 1} of ${sliced.totalChunks} (${sliced.fileName}).`
      );
    } catch (err) {
      const errMsg =
        err instanceof Error && err.message
          ? err.message
          : isRtl
          ? 'فشلت إعادة رفع هذا الجزء بسبب ضعف الاتصال.'
          : 'Failed to re-upload this chunk due to poor connection.';
      const nextAttempts = (target.attempts || 1) + 1;
      updateChunkItem(sliced.key, {
        status: 'failed',
        percent: 0,
        attempts: nextAttempts,
        errorMessage: errMsg,
      });
      persistFailedChunkRecord({
        id: `${activeUploadId}:${sliced.key}`,
        uploadId: activeUploadId,
        fingerprint: chunkSessionRef.current.fingerprint || currentFilesSig,
        chunkKey: sliced.key,
        fileIndex: sliced.fileIndex,
        fileName: sliced.fileName,
        mimeType: sliced.mimeType,
        chunkIndex: sliced.chunkIndex,
        totalChunks: sliced.totalChunks,
        chunkSizeBytes: sliced.blob.size,
        totalBytes: sliced.totalBytes,
        errorMessage: errMsg,
        attempts: nextAttempts,
        failedAt: new Date().toISOString(),
      });
      setError(errMsg);
      void connectivity.recheck();
    } finally {
      setRetryingChunkIds((prev) => {
        const next = { ...prev };
        delete next[retryKey];
        return next;
      });
    }
  };

  /**
   * Analyzes prepared files using custom Blob.slice() chunking (<= 1MB per chunk) with
   * live per-chunk progress bars, localStorage failed-chunk error logging, automatic
   * exponential-backoff retry, and manual Pause/Resume support.
   */
  const analyzeFilesWithChunking = async (
    preparedFiles: File[],
    formInput: NewProjectFormInput,
    signal: AbortSignal
  ) => {
    const totalBytes = preparedFiles.reduce((sum, f) => sum + (f.size || 0), 0);
    const shouldChunk = preparedFiles.length > 0 && totalBytes > 0;

    if (!shouldChunk) {
      return apiAnalyzeFiles(preparedFiles, formInput, {
        signal,
        onProgress: handleAnalyzeProgress,
        preferChunked: false,
      });
    }

    const fingerprint = preparedFiles.map((f) => `${f.name}:${f.size}:${f.lastModified}`).join('|');
    if (chunkSessionRef.current.fingerprint !== fingerprint || !chunkSessionRef.current.uploadId) {
      chunkSessionRef.current = {
        uploadId: generateUploadSessionId(),
        fingerprint,
        uploadedChunks: new Set<string>(),
      };
    }
    const session = chunkSessionRef.current;
    preparedFingerprintRef.current = fingerprint;

    const allChunks = preparedFiles.flatMap((file, fileIndex) =>
      sliceFileIntoChunks(file, fileIndex, MAX_UPLOAD_CHUNK_BYTES)
    );
    preparedChunksRef.current = new Map(allChunks.map((c) => [c.key, c]));
    const totalChunksAll = allChunks.length;

    // Seed visual per-chunk progress bars (preserving already-uploaded chunks on resume)
    setChunkItems(
      allChunks.map((chunk) => {
        const alreadyDone = session.uploadedChunks.has(chunk.key);
        return {
          key: chunk.key,
          fileIndex: chunk.fileIndex,
          fileName: chunk.fileName,
          chunkIndex: chunk.chunkIndex,
          totalChunks: chunk.totalChunks,
          sizeBytes: chunk.blob.size,
          percent: alreadyDone ? 100 : 0,
          status: alreadyDone ? 'uploaded' : 'pending',
          attempts: alreadyDone ? 1 : 0,
        };
      })
    );

    const uploadChunkQueue = async (onlyKeys?: Set<string>) => {
      setIsChunkUploading(true);
      try {
        for (const chunk of allChunks) {
          if (signal.aborted) {
            throw new Error('تم إلغاء العملية بناءً على طلبك.');
          }
          if (onlyKeys && !onlyKeys.has(chunk.key)) continue;
          if (!onlyKeys && session.uploadedChunks.has(chunk.key)) continue;

          // Respect manual pause triggered via ConnectivityMonitor
          if (uploadPausedRef.current) {
            updateChunkItem(chunk.key, { status: 'paused' });
          }
          await waitIfUploadPaused(signal);

          const chunkBase64 = await readChunkBlobAsBase64(chunk.blob);
          const doneBefore = session.uploadedChunks.size;
          const pctBefore = Math.min(99, Math.round((doneBefore / Math.max(1, totalChunksAll)) * 100));

          updateChunkItem(chunk.key, {
            status: 'uploading',
            percent: 5,
            errorMessage: undefined,
          });
          setChunkProgress({
            uploadedChunks: doneBefore,
            totalChunks: totalChunksAll,
            percent: pctBefore,
          });
          setLiveProgressMsg(
            isRtl
              ? `جارٍ رفع الجزء ${chunk.chunkIndex + 1} من ${chunk.totalChunks} (${chunk.fileName})...`
              : `Uploading chunk ${chunk.chunkIndex + 1} of ${chunk.totalChunks} (${chunk.fileName})...`
          );

          let uploadedOk = false;
          let lastChunkErr: unknown = null;
          let attemptsMade = 0;

          for (let attempt = 0; attempt <= MAX_CHUNK_AUTO_RETRIES; attempt++) {
            if (uploadPausedRef.current) {
              updateChunkItem(chunk.key, { status: 'paused' });
            }
            await waitIfUploadPaused(signal);
            if (signal.aborted) {
              throw new Error('تم إلغاء العملية بناءً على طلبك.');
            }
            attemptsMade = attempt + 1;
            updateChunkItem(chunk.key, {
              status: attempt === 0 ? 'uploading' : 'retrying',
              attempts: attemptsMade,
              percent: 5,
            });
            try {
              await apiUploadFileChunk(
                {
                  uploadId: session.uploadId,
                  fileIndex: chunk.fileIndex,
                  fileName: chunk.fileName,
                  mimeType: chunk.mimeType,
                  chunkIndex: chunk.chunkIndex,
                  totalChunks: chunk.totalChunks,
                  totalBytes: chunk.totalBytes,
                  chunkBase64,
                },
                {
                  signal,
                  timeoutMs: 28_000,
                  onUploadProgress: (pct) => {
                    updateChunkItem(chunk.key, {
                      percent: pct,
                      status: attempt === 0 ? 'uploading' : 'retrying',
                    });
                    const overallPct = Math.min(
                      99,
                      Math.round(((doneBefore + pct / 100) / Math.max(1, totalChunksAll)) * 100)
                    );
                    setChunkProgress({
                      uploadedChunks: doneBefore,
                      totalChunks: totalChunksAll,
                      percent: overallPct,
                    });
                  },
                }
              );
              uploadedOk = true;
              break;
            } catch (err) {
              lastChunkErr = err;
              if (signal.aborted) throw err;
              const status =
                typeof err === 'object' &&
                err !== null &&
                'status' in err &&
                typeof (err as { status?: unknown }).status === 'number'
                  ? (err as { status: number }).status
                  : undefined;
              // Never retry permanent client/auth errors, but still log the failed chunk in localStorage
              if (status === 400 || status === 401 || status === 403 || status === 413) {
                const permMsg =
                  err instanceof Error && err.message
                    ? err.message
                    : isRtl
                    ? 'رفض الخادم استلام هذا الجزء من الملف.'
                    : 'Server rejected this file chunk.';
                updateChunkItem(chunk.key, {
                  status: 'failed',
                  percent: 0,
                  attempts: attemptsMade,
                  errorMessage: permMsg,
                });
                persistFailedChunkRecord({
                  id: `${session.uploadId}:${chunk.key}`,
                  uploadId: session.uploadId,
                  fingerprint,
                  chunkKey: chunk.key,
                  fileIndex: chunk.fileIndex,
                  fileName: chunk.fileName,
                  mimeType: chunk.mimeType,
                  chunkIndex: chunk.chunkIndex,
                  totalChunks: chunk.totalChunks,
                  chunkSizeBytes: chunk.blob.size,
                  totalBytes: chunk.totalBytes,
                  errorMessage: permMsg,
                  attempts: attemptsMade,
                  failedAt: new Date().toISOString(),
                });
                throw err;
              }
              if (attempt < MAX_CHUNK_AUTO_RETRIES) {
                const delayMs = 900 * Math.pow(2, attempt);
                updateChunkItem(chunk.key, {
                  status: 'retrying',
                  percent: 0,
                  attempts: attemptsMade,
                  errorMessage:
                    err instanceof Error ? err.message : undefined,
                });
                setLiveProgressMsg(
                  isRtl
                    ? `تعثر إرسال الجزء ${chunk.chunkIndex + 1} من ${chunk.totalChunks} — جارٍ إعادة الإرسال تلقائيًا (محاولة ${attempt + 2} من ${MAX_CHUNK_AUTO_RETRIES + 1})...`
                    : `Chunk ${chunk.chunkIndex + 1}/${chunk.totalChunks} failed — auto-retrying (${attempt + 2}/${MAX_CHUNK_AUTO_RETRIES + 1})...`
                );
                void connectivity.recheck();
                await sleepWithAbort(delayMs, signal);
              }
            }
          }

          if (!uploadedOk) {
            const rawErrMsg =
              lastChunkErr instanceof Error && lastChunkErr.message
                ? lastChunkErr.message
                : isRtl
                ? 'انقطع الاتصال أثناء إرسال هذا الجزء.'
                : 'Connection dropped while uploading this chunk.';
            updateChunkItem(chunk.key, {
              status: 'failed',
              percent: 0,
              attempts: attemptsMade,
              errorMessage: rawErrMsg,
            });
            persistFailedChunkRecord({
              id: `${session.uploadId}:${chunk.key}`,
              uploadId: session.uploadId,
              fingerprint,
              chunkKey: chunk.key,
              fileIndex: chunk.fileIndex,
              fileName: chunk.fileName,
              mimeType: chunk.mimeType,
              chunkIndex: chunk.chunkIndex,
              totalChunks: chunk.totalChunks,
              chunkSizeBytes: chunk.blob.size,
              totalBytes: chunk.totalBytes,
              errorMessage: rawErrMsg,
              attempts: attemptsMade,
              failedAt: new Date().toISOString(),
            });

            const savedCount = session.uploadedChunks.size;
            const detail =
              savedCount > 0
                ? isRtl
                  ? `فشل رفع الجزء ${chunk.chunkIndex + 1} من ${chunk.totalChunks} وتم تسجيله في سجل الأخطاء. تم حفظ ${savedCount} أجزاء على الخادم — يمكنك إعادة محاولة الجزء الفاشل بشكل فردي أو استئناف الرفع.`
                  : `Chunk ${chunk.chunkIndex + 1}/${chunk.totalChunks} failed and was logged. ${savedCount} chunks are saved — retry the failed chunk individually or resume.`
                : isRtl
                ? `فشل رفع الجزء ${chunk.chunkIndex + 1} من ${chunk.totalChunks} (${rawErrMsg}). تم حفظه في قائمة الأخطاء لإعادة المحاولة الفردية.`
                : `Chunk ${chunk.chunkIndex + 1}/${chunk.totalChunks} failed (${rawErrMsg}). Saved to error log for individual retry.`;
            throw new Error(detail);
          }

          session.uploadedChunks.add(chunk.key);
          updateChunkItem(chunk.key, {
            status: 'uploaded',
            percent: 100,
            attempts: attemptsMade,
            errorMessage: undefined,
          });
          removeFailedChunkRecord({
            fileName: chunk.fileName,
            chunkIndex: chunk.chunkIndex,
          });

          const doneAfter = session.uploadedChunks.size;
          const pctAfter = Math.min(100, Math.round((doneAfter / Math.max(1, totalChunksAll)) * 100));
          setChunkProgress({
            uploadedChunks: doneAfter,
            totalChunks: totalChunksAll,
            percent: pctAfter,
          });
          setLiveProgressMsg(
            doneAfter >= totalChunksAll
              ? isRtl
                ? 'اكتمل رفع جميع الأجزاء بنجاح (100%)، جارٍ تحليل محتوى الدرس...'
                : 'All chunks uploaded (100%), analyzing lesson content...'
              : isRtl
              ? `تم رفع ${doneAfter} من ${totalChunksAll} أجزاء بنجاح (${pctAfter}%)`
              : `Uploaded ${doneAfter} of ${totalChunksAll} chunks (${pctAfter}%)`
          );
        }
      } finally {
        setIsChunkUploading(false);
        uploadPausedRef.current = false;
        setIsUploadPaused(false);
      }
    };

    await uploadChunkQueue();

    try {
      const res = await apiAnalyzeChunkedSession(session.uploadId, preparedFiles.length, formInput, {
        signal,
        onProgress: handleAnalyzeProgress,
      });
      removeFailedChunkRecord({ uploadId: session.uploadId });
      session.uploadedChunks.clear();
      setChunkItems([]);
      return res;
    } catch (err) {
      const status =
        typeof err === 'object' &&
        err !== null &&
        'status' in err &&
        typeof (err as { status?: unknown }).status === 'number'
          ? (err as { status: number }).status
          : undefined;
      if (status === 410 || status === 409) {
        // Session expired on server restart or missing chunk — re-upload cleanly once
        session.uploadId = generateUploadSessionId();
        session.uploadedChunks.clear();
        setChunkItems((prev) =>
          prev.map((item) => ({
            ...item,
            status: 'pending',
            percent: 0,
            errorMessage: undefined,
          }))
        );
        await uploadChunkQueue();
        const retriedRes = await apiAnalyzeChunkedSession(
          session.uploadId,
          preparedFiles.length,
          formInput,
          {
            signal,
            onProgress: handleAnalyzeProgress,
          }
        );
        removeFailedChunkRecord({ uploadId: session.uploadId });
        session.uploadedChunks.clear();
        setChunkItems([]);
        return retriedRes;
      }
      throw err;
    }
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (isDemoMode) {
      setError(
        isRtl
          ? 'يرجى تسجيل الدخول بحساب معلم لتشغيل تحليل Gemini API وحفظ مشروعك في السحابة.'
          : 'Please sign in with a teacher account to run Gemini AI analysis and save to the cloud.'
      );
      return;
    }

    if (!isOnline) {
      setError(
        isRtl
          ? 'يتطلب التحليل بالذكاء الاصطناعي اتصالًا نشطًا بالإنترنت.'
          : 'AI analysis requires an active internet connection.'
      );
      return;
    }

    if (files.length === 0 && !form.rawTextNotes?.trim()) {
      setError(
        isRtl
          ? 'يرجى رفع ملف درس (PDF أو صور) أو لصق نص الدرس في الحقل المخصص.'
          : 'Please upload a lesson file (PDF/images) or paste lesson source text.'
      );
      return;
    }

    const lowQualityPdfs = files
      .map((f) => ({ file: f, report: pdfQualityMap[getFileFingerprint(f)] }))
      .filter((item): item is { file: File; report: PdfQualityReport } => item.report?.qualityLevel === 'low');
    if (lowQualityPdfs.length > 0 && acknowledgedLowQualityRef.current !== currentFilesSig) {
      setLowQualityModalAction('detailed');
      return;
    }

    activeAbortRef.current?.abort();
    const controller = new AbortController();
    activeAbortRef.current = controller;
    setLoadingStage('analyzing');
    setLiveProgressMsg(
      isRtl ? 'جارٍ تجهيز الملفات والاتصال بالخادم...' : 'Preparing files and connecting to server...'
    );
    try {
      const preparedFiles = await prepareFilesForAnalysis(files);
      if (controller.signal.aborted) return;
      const res = await analyzeFilesWithChunking(preparedFiles, form, controller.signal);
      setAnalysis(res.analysis);
      setTokensReport(res.tokensUsed || 0);

      // Populate empty optional fields with Gemini's inferred suggestions for teacher review
      setForm((prev) => ({
        ...prev,
        title: prev.title.trim() || res.analysis.suggestedTitle || '',
        subject: prev.subject.trim() || res.analysis.suggestedSubject || '',
        stage: prev.stage.trim() || res.analysis.suggestedStage || '',
        grade: prev.grade.trim() || res.analysis.suggestedGrade || '',
        lessonType: prev.lessonType.trim() || res.analysis.suggestedLessonType || '',
      }));
      setStep('review');
    } catch (err) {
      void connectivity.recheck();
      setError(formatWizardError(err, 'فشل تحليل الملف. يمكنك الضغط على «إعادة المحاولة الآن» للمتابعة.', 'Failed to analyze file.'));
    } finally {
      if (activeAbortRef.current === controller) {
        activeAbortRef.current = null;
      }
      setLoadingStage('idle');
      setLiveProgressMsg('');
      setChunkProgress(null);
    }
  };

  const handleGenerateFullPackage = async () => {
    if (!analysis) return;
    setError('');
    if (!form.title.trim() || !form.subject.trim()) {
      setError(isRtl ? 'يرجى تأكيد عنوان الدرس والمادة الدراسية قبل التوليد.' : 'Please confirm lesson title and subject.');
      return;
    }

    activeAbortRef.current?.abort();
    const controller = new AbortController();
    activeAbortRef.current = controller;
    setLoadingStage('generating');
    const outputsSummary = formatRequestedOutputsSummary(requestedOutputs, lang);
    setLiveProgressMsg(
      isRtl
        ? `جارٍ بناء: ${outputsSummary}...`
        : `Building: ${outputsSummary}...`
    );
    try {
      const generated = await apiGeneratePackage(form, analysis, {
        signal: controller.signal,
        onProgress: handleAnalyzeProgress,
        requestedOutputs,
      });
      if (controller.signal.aborted) return;
      const projectId = generateProjectId();
      const nowIso = new Date().toISOString();

      const newProject: LessonProject = {
        id: projectId,
        ownerId: userId,
        title: form.title.trim(),
        subject: form.subject.trim(),
        stage: form.stage.trim(),
        grade: form.grade.trim(),
        semester: form.semester.trim(),
        durationMinutes: form.durationMinutes,
        studentLevel: form.studentLevel.trim(),
        language: form.language,
        lessonType: form.lessonType.trim(),
        requestedSlides: form.requestedSlides,
        interactivityLevel: form.interactivityLevel,
        teachingStyle: form.teachingStyle,
        status: 'ready',
        sourceFile: files[0]
          ? {
              name: files[0].name,
              mimeType: resolveClientMimeType(files[0].name, files[0].type),
              sizeBytes: files[0].size,
              pageCount: analysis.pageCountEstimate || 1,
              unreadablePages: analysis.unreadablePages || [],
            }
          : {
              name: 'نص_الدرس_المباشر.txt',
              mimeType: 'text/plain',
              sizeBytes: (form.rawTextNotes || '').length,
              pageCount: 1,
              unreadablePages: [],
            },
        analysis,
        ...(generated.lessonPlan
          ? {
              lessonPlan: generated.lessonPlan.officialPrepForm
                ? {
                    ...generated.lessonPlan,
                    officialPrepForm: {
                      ...generated.lessonPlan.officialPrepForm,
                      date: getTodayLocalIsoDate(),
                    },
                  }
                : generated.lessonPlan,
            }
          : {}),
        ...(generated.interactiveLesson ? { interactiveLesson: generated.interactiveLesson } : {}),
        ...(generated.presentation ? { presentation: generated.presentation } : {}),
        ...(generated.questionBank ? { questionBank: generated.questionBank } : {}),
        ...(generated.electronicCompetition ? { electronicCompetition: generated.electronicCompetition } : {}),
        ...(generated.educationalGame ? { educationalGame: generated.educationalGame } : {}),
        ...(generated.educationalReel ? { educationalReel: generated.educationalReel } : {}),
        designConfig: selectedDesignConfig,
        ...(generated.qualityAudit ? { qualityAudit: generated.qualityAudit } : {}),
        isShared: false,
        revisionCount: 1,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      recordUsedTemplate(selectedDesignConfig.templateId);
      setLoadingStage('saving');
      await saveNewProjectResiliently(newProject);
      uploadSourceInBackground(userId, projectId, files[0]);
      void incrementAiUsageCount(userId, aiUsageCount).catch(() => {});

      onProjectCreated(newProject, resolveInitialTabForOutputs(requestedOutputs));
    } catch (err) {
      setError(formatWizardError(err, 'تعذر توليد الحزمة التعليمية.', 'Failed to generate lesson package.'));
    } finally {
      if (activeAbortRef.current === controller) {
        activeAbortRef.current = null;
      }
      setLoadingStage('idle');
      setLiveProgressMsg('');
    }
  };

  // One-click 2-Step Quick Lesson Preparation (Upload Source + Pick Grade -> Analyze & Generate Full Package)
  const handleQuickGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (isDemoMode) {
      setError(
        isRtl
          ? 'يرجى تسجيل الدخول بحساب معلّم لتشغيل التحضير السريع وحفظ الحصة في السحابة.'
          : 'Please sign in with a teacher account to run Quick Prep and save to the cloud.'
      );
      return;
    }
    if (!isOnline) {
      setError(
        isRtl
          ? 'يتطلب التحضير السريع اتصالًا نشطًا بالإنترنت.'
          : 'Quick Prep requires an active internet connection.'
      );
      return;
    }
    if (files.length === 0 && !form.rawTextNotes?.trim()) {
      setError(
        isRtl
          ? 'الخطوة 1: يرجى رفع صفحة الكتاب (PDF أو صورة) أو لصق نص الدرس.'
          : 'Step 1: Please upload a textbook page (PDF/image) or paste lesson text.'
      );
      return;
    }

    const lowQualityPdfs = files
      .map((f) => ({ file: f, report: pdfQualityMap[getFileFingerprint(f)] }))
      .filter((item): item is { file: File; report: PdfQualityReport } => item.report?.qualityLevel === 'low');
    if (lowQualityPdfs.length > 0 && acknowledgedLowQualityRef.current !== currentFilesSig) {
      setLowQualityModalAction('quick');
      return;
    }

    const fingerprint = buildSourceFingerprint(files, form.rawTextNotes);
    const canReuseCachedAnalysis = Boolean(analysis && quickAnalysisKey === fingerprint);

    activeAbortRef.current?.abort();
    const controller = new AbortController();
    activeAbortRef.current = controller;

    try {
      let preparedFiles: File[] = files;
      let inferredAnalysis: SourceAnalysis;

      if (canReuseCachedAnalysis && analysis) {
        inferredAnalysis = analysis;
      } else {
        setLoadingStage('analyzing');
        setLiveProgressMsg(
          isRtl ? 'جارٍ تجهيز الملفات والاتصال بالخادم...' : 'Preparing files and connecting to server...'
        );
        preparedFiles = await prepareFilesForAnalysis(files);
        if (controller.signal.aborted) return;
        const analyzeRes = await analyzeFilesWithChunking(preparedFiles, form, controller.signal);
        inferredAnalysis = analyzeRes.analysis;
        setAnalysis(inferredAnalysis);
        setQuickAnalysisKey(fingerprint);
      }

      if (controller.signal.aborted) return;

      const resolvedGrade = (form.grade.trim() || inferredAnalysis.suggestedGrade || '').slice(0, 100);
      const resolvedStage = resolveStageLabelForGrade(
        resolvedGrade,
        form.stage.trim() || inferredAnalysis.suggestedStage || ''
      ).slice(0, 100);

      const resolvedForm: NewProjectFormInput = {
        ...form,
        title: (form.title.trim() || inferredAnalysis.suggestedTitle || (isRtl ? 'درس تربية دينية جديد' : 'New Lesson')).slice(0, 200),
        subject: (form.subject.trim() || inferredAnalysis.suggestedSubject || (isRtl ? 'التربية الدينية' : 'Religious Education')).slice(0, 120),
        stage: resolvedStage,
        grade: resolvedGrade,
        semester: (form.semester.trim() || (isRtl ? 'الفصل الدراسي الأول' : 'First Semester')).slice(0, 80),
        lessonType: (form.lessonType.trim() || inferredAnalysis.suggestedLessonType || (isRtl ? 'شرح مفاهيمي وتطبيقي' : 'Conceptual')).slice(0, 100),
        durationMinutes: Math.min(240, Math.max(10, Number(form.durationMinutes) || defaultDuration || 35)),
        requestedSlides: Math.min(30, Math.max(14, Number(form.requestedSlides) || 18)),
      };
      setForm(resolvedForm);

      setLoadingStage('generating');
      const quickOutputsSummary = formatRequestedOutputsSummary(requestedOutputs, lang);
      setLiveProgressMsg(
        isRtl
          ? `جارٍ بناء: ${quickOutputsSummary}...`
          : `Building: ${quickOutputsSummary}...`
      );
      const generated = await apiGeneratePackage(resolvedForm, inferredAnalysis, {
        signal: controller.signal,
        onProgress: handleAnalyzeProgress,
        requestedOutputs,
      });
      if (controller.signal.aborted) return;
      const projectId = generateProjectId();
      const nowIso = new Date().toISOString();

      const newProject: LessonProject = {
        id: projectId,
        ownerId: userId,
        title: resolvedForm.title,
        subject: resolvedForm.subject,
        stage: resolvedForm.stage,
        grade: resolvedForm.grade,
        semester: resolvedForm.semester,
        durationMinutes: resolvedForm.durationMinutes,
        studentLevel: resolvedForm.studentLevel,
        language: resolvedForm.language,
        lessonType: resolvedForm.lessonType,
        requestedSlides: resolvedForm.requestedSlides,
        interactivityLevel: resolvedForm.interactivityLevel,
        teachingStyle: resolvedForm.teachingStyle,
        status: 'ready',
        sourceFile: preparedFiles[0]
          ? {
              name: preparedFiles[0].name,
              mimeType: resolveClientMimeType(preparedFiles[0].name, preparedFiles[0].type),
              sizeBytes: preparedFiles[0].size,
              pageCount: inferredAnalysis.pageCountEstimate || 1,
              unreadablePages: inferredAnalysis.unreadablePages || [],
            }
          : {
              name: 'نص_الدرس_المباشر.txt',
              mimeType: 'text/plain',
              sizeBytes: (resolvedForm.rawTextNotes || '').length,
              pageCount: 1,
              unreadablePages: [],
            },
        analysis: inferredAnalysis,
        ...(generated.lessonPlan
          ? {
              lessonPlan: generated.lessonPlan.officialPrepForm
                ? {
                    ...generated.lessonPlan,
                    officialPrepForm: {
                      ...generated.lessonPlan.officialPrepForm,
                      date: getTodayLocalIsoDate(),
                    },
                  }
                : generated.lessonPlan,
            }
          : {}),
        ...(generated.interactiveLesson ? { interactiveLesson: generated.interactiveLesson } : {}),
        ...(generated.presentation ? { presentation: generated.presentation } : {}),
        ...(generated.questionBank ? { questionBank: generated.questionBank } : {}),
        ...(generated.electronicCompetition ? { electronicCompetition: generated.electronicCompetition } : {}),
        ...(generated.educationalGame ? { educationalGame: generated.educationalGame } : {}),
        ...(generated.educationalReel ? { educationalReel: generated.educationalReel } : {}),
        designConfig: selectedDesignConfig,
        ...(generated.qualityAudit ? { qualityAudit: generated.qualityAudit } : {}),
        isShared: false,
        revisionCount: 1,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      recordUsedTemplate(selectedDesignConfig.templateId);
      setLoadingStage('saving');
      await saveNewProjectResiliently(newProject);
      uploadSourceInBackground(userId, projectId, preparedFiles[0]);
      void incrementAiUsageCount(userId, aiUsageCount).catch(() => {});

      onProjectCreated(newProject, resolveInitialTabForOutputs(requestedOutputs));
    } catch (err) {
      void connectivity.recheck();
      setError(formatWizardError(err, 'تعذر إتمام التحضير السريع للحصة.', 'Quick lesson generation failed.'));
    } finally {
      if (activeAbortRef.current === controller) {
        activeAbortRef.current = null;
      }
      setLoadingStage('idle');
      setLiveProgressMsg('');
      setChunkProgress(null);
    }
  };

  const triggerManualRetry = () => {
    const fakeEvent = { preventDefault: () => {} } as React.FormEvent;
    if (step === 'review') {
      void handleGenerateFullPackage();
    } else if (wizardMode === 'quick') {
      void handleQuickGenerate(fakeEvent);
    } else {
      void handleAnalyze(fakeEvent);
    }
  };

  const renderPdfQualityFeedback = (file: File) => {
    if (!isPdfFile(file)) return null;
    const fp = getFileFingerprint(file);
    const isChecking = Boolean(inspectingPdfMap[fp]);
    const report = pdfQualityMap[fp];

    if (isChecking) {
      return (
        <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0B1F3A] dark:text-slate-100 shrink-0" />
          <span>{isRtl ? 'جارٍ فحص وضوح وجودة الصور داخل ملف PDF...' : 'Checking PDF image resolution & clarity...'}</span>
        </div>
      );
    }

    if (!report) return null;

    const issues = isRtl ? report.issuesAr : report.issuesEn;
    const recommendations = isRtl ? report.recommendationsAr : report.recommendationsEn;

    if (report.qualityLevel === 'high') {
      return (
        <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-emerald-800 dark:text-emerald-200">
          <span className="inline-flex items-center gap-1 font-bold">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span>
              {report.isScannedOnly
                ? isRtl
                  ? 'جودة الصور داخل PDF ممتازة للتحليل'
                  : 'High-clarity scanned PDF'
                : isRtl
                ? 'جودة ملف PDF ممتازة (نص رقمي واضح)'
                : 'Excellent PDF quality (crisp digital text)'}
            </span>
          </span>
          {report.estimatedMinDpi !== null && (
            <span className="font-mono-num text-[10px] text-emerald-700 dark:text-emerald-300 bg-emerald-100/80 px-1.5 py-0.5 rounded font-bold">
              ≈ {report.estimatedMinDpi} DPI
            </span>
          )}
        </div>
      );
    }

    if (report.qualityLevel === 'medium') {
      return (
        <div className="pt-2 border-t border-amber-200/80 rounded-lg bg-amber-50/80 px-2.5 py-2 space-y-1 text-[11px] text-amber-950 dark:text-amber-200">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="inline-flex items-center gap-1 font-bold text-amber-800 dark:text-amber-200">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span>{isRtl ? 'جودة متوسطة لصور الملف' : 'Moderate PDF Image Quality'}</span>
            </span>
            {report.estimatedMinDpi !== null && (
              <span className="font-mono-num text-[10px] bg-amber-100 dark:bg-amber-950/55 text-amber-900 dark:text-amber-200 px-1.5 py-0.5 rounded font-bold">
                ≈ {report.estimatedMinDpi} DPI
              </span>
            )}
          </div>
          {issues[0] && <p className="text-[10.5px] leading-snug text-amber-900/90">{issues[0]}</p>}
        </div>
      );
    }

    return (
      <div className="pt-2 border-t border-red-200 dark:border-rose-800/70 rounded-lg bg-red-50/90 px-2.5 py-2 space-y-1.5 text-[11px] text-red-900 dark:text-rose-200">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span className="inline-flex items-center gap-1 font-extrabold text-red-800 dark:text-rose-200">
            <AlertTriangle className="w-3.5 h-3.5 text-red-600 shrink-0" />
            <span>
              {isRtl
                ? 'تنبيه: صور غير واضحة أو دقة منخفضة داخل PDF'
                : 'Warning: Blurry or Low-Resolution Images in PDF'}
            </span>
          </span>
          {report.estimatedMinDpi !== null && (
            <span className="font-mono-num text-[10px] bg-red-100 dark:bg-rose-950/50 text-red-800 dark:text-rose-200 px-1.5 py-0.5 rounded font-bold">
              ≈ {report.estimatedMinDpi} DPI
            </span>
          )}
        </div>
        <ul className="space-y-0.5 text-[10.5px] text-red-800 dark:text-rose-200 leading-snug">
          {issues.map((msg, i) => (
            <li key={i}>• {msg}</li>
          ))}
        </ul>
        {recommendations[0] && (
          <p className="text-[10px] font-semibold text-red-900/80 pt-0.5">
            {isRtl ? `توصية: ${recommendations[0]}` : `Tip: ${recommendations[0]}`}
          </p>
        )}
      </div>
    );
  };

  const renderChunkProgressAndErrorLog = () => {
    const hasLiveChunks = chunkItems.length > 0;
    const hasFailedLog = failedChunkLogs.length > 0;
    if (!hasLiveChunks && !hasFailedLog) return null;

    const uploadedLiveCount = chunkItems.filter((c) => c.status === 'uploaded').length;
    const failedLiveCount = chunkItems.filter((c) => c.status === 'failed').length;
    const overallChunkPercent = hasLiveChunks
      ? Math.min(
          100,
          Math.round(
            chunkItems.reduce((sum, c) => sum + (c.status === 'uploaded' ? 100 : c.percent), 0) /
              Math.max(1, chunkItems.length)
          )
        )
      : 0;
    const allLiveChunksUploaded = hasLiveChunks && uploadedLiveCount === chunkItems.length;

    return (
      <div className="space-y-3">
        {/* Live Per-Chunk Visual Progress Bars */}
        {hasLiveChunks && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-950 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#0B1F3A] dark:text-slate-100 shrink-0" />
                <span className="text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100">
                  {isRtl
                    ? `متابعة رفع أجزاء الملف لحظيًا (${uploadedLiveCount} / ${chunkItems.length})`
                    : `Live Chunk Upload Progress (${uploadedLiveCount} / ${chunkItems.length})`}
                </span>
              </div>
              <div className="flex items-center gap-2 text-[11px] font-mono-num">
                {failedLiveCount > 0 && (
                  <span className="px-2 py-0.5 rounded-md bg-red-100 dark:bg-rose-950/50 text-red-700 dark:text-rose-300 font-bold">
                    {isRtl ? `${failedLiveCount} فشل` : `${failedLiveCount} failed`}
                  </span>
                )}
                <span className="font-extrabold text-[#0B1F3A] dark:text-slate-100">{overallChunkPercent}%</span>
              </div>
            </div>

            {/* Overall Progress Bar */}
            <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${
                  failedLiveCount > 0
                    ? 'bg-amber-500'
                    : allLiveChunksUploaded
                    ? 'bg-emerald-600'
                    : 'bg-[#0B1F3A]'
                }`}
                style={{ width: `${Math.max(overallChunkPercent > 0 ? 3 : 0, overallChunkPercent)}%` }}
              />
            </div>

            {/* Individual Chunk Rows with Dedicated Progress Bar */}
            <div className="space-y-2 max-h-60 overflow-y-auto pe-1">
              {chunkItems.map((chunk) => {
                const isRetryingOne = Boolean(retryingChunkIds[chunk.key]);
                const barColor =
                  chunk.status === 'uploaded'
                    ? 'bg-emerald-600'
                    : chunk.status === 'failed'
                    ? 'bg-red-600'
                    : chunk.status === 'retrying' || chunk.status === 'paused'
                    ? 'bg-amber-500'
                    : chunk.status === 'uploading'
                    ? 'bg-[#0B1F3A]'
                    : 'bg-slate-300';

                const statusLabel =
                  chunk.status === 'uploaded'
                    ? isRtl
                      ? 'مكتمل'
                      : 'Uploaded'
                    : chunk.status === 'failed'
                    ? isRtl
                      ? 'فشل الرفع'
                      : 'Failed'
                    : chunk.status === 'retrying'
                    ? isRtl
                      ? `إعادة محاولة (${chunk.attempts})`
                      : `Retrying (${chunk.attempts})`
                    : chunk.status === 'paused'
                    ? isRtl
                      ? 'متوقف مؤقتًا'
                      : 'Paused'
                    : chunk.status === 'uploading'
                    ? isRtl
                      ? 'جارٍ الرفع'
                      : 'Uploading'
                    : isRtl
                    ? 'في الانتظار'
                    : 'Queued';

                return (
                  <div
                    key={chunk.key}
                    className={`rounded-lg border p-2.5 text-xs transition-colors ${
                      chunk.status === 'failed'
                        ? 'border-red-200 dark:border-rose-800/70 bg-red-50/70'
                        : chunk.status === 'uploaded'
                        ? 'border-emerald-200/80 bg-emerald-50/40'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                      <div className="flex items-center gap-1.5 min-w-0 flex-1">
                        {chunk.status === 'uploaded' ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        ) : chunk.status === 'failed' ? (
                          <AlertTriangle className="w-3.5 h-3.5 text-red-600 shrink-0" />
                        ) : chunk.status === 'paused' ? (
                          <Pause className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        ) : chunk.status === 'uploading' || chunk.status === 'retrying' ? (
                          <Loader2 className="w-3.5 h-3.5 text-[#0B1F3A] dark:text-slate-100 animate-spin shrink-0" />
                        ) : (
                          <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        )}
                        <span className="font-bold text-[#0B1F3A] dark:text-slate-100 shrink-0">
                          {isRtl
                            ? `الجزء ${chunk.chunkIndex + 1} من ${chunk.totalChunks}`
                            : `Chunk ${chunk.chunkIndex + 1}/${chunk.totalChunks}`}
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          · {chunk.fileName}
                        </span>
                        <span className="text-[10px] font-mono-num text-slate-400 shrink-0">
                          ({formatChunkBytesLabel(chunk.sizeBytes)})
                        </span>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                            chunk.status === 'uploaded'
                              ? 'bg-emerald-100 dark:bg-emerald-950/55 text-emerald-800 dark:text-emerald-200'
                              : chunk.status === 'failed'
                              ? 'bg-red-100 dark:bg-rose-950/50 text-red-700 dark:text-rose-300'
                              : chunk.status === 'retrying' || chunk.status === 'paused'
                              ? 'bg-amber-100 dark:bg-amber-950/55 text-amber-800 dark:text-amber-200'
                              : chunk.status === 'uploading'
                              ? 'bg-[#0B1F3A]/10 text-[#0B1F3A] dark:text-slate-100'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {statusLabel}
                        </span>
                        <span className="text-[11px] font-mono-num font-extrabold text-[#0B1F3A] dark:text-slate-100 w-9 text-end">
                          {chunk.percent}%
                        </span>
                        {chunk.status === 'failed' && loadingStage === 'idle' && (
                          <button
                            type="button"
                            disabled={isRetryingOne}
                            onClick={() => void handleRetrySingleChunk(chunk)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-red-700 text-white text-[11px] font-bold hover:bg-red-800 disabled:opacity-50 transition-colors"
                          >
                            {isRetryingOne ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <RefreshCw className="w-3 h-3" />
                            )}
                            <span>{isRtl ? 'إعادة المحاولة' : 'Retry'}</span>
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="w-full h-1.5 rounded-full bg-slate-200/90 overflow-hidden">
                      <div
                        className={`h-full transition-all duration-200 ${barColor}`}
                        style={{
                          width: `${chunk.status === 'failed' ? 100 : Math.max(chunk.percent > 0 ? 4 : 0, chunk.percent)}%`,
                        }}
                      />
                    </div>

                    {chunk.errorMessage && chunk.status === 'failed' && (
                      <p className="text-[11px] text-red-700 dark:text-rose-300 mt-1 leading-snug">{chunk.errorMessage}</p>
                    )}
                  </div>
                );
              })}
            </div>

            {allLiveChunksUploaded && loadingStage === 'idle' && (
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-emerald-800 dark:text-emerald-200 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    {isRtl
                      ? 'اكتمل رفع جميع الأجزاء بنجاح! يمكنك متابعة التحليل الآن.'
                      : 'All chunks uploaded successfully! Continue analysis now.'}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={triggerManualRetry}
                  className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800 transition-colors"
                >
                  {isRtl ? 'متابعة تحليل الملف الآن' : 'Continue Analysis Now'}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Persisted Failed Chunks Log (stored in localStorage for individual retry) */}
        {hasFailedLog && (
          <div className="rounded-xl border border-red-200 dark:border-rose-800/70 bg-red-50/75 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                <div>
                  <p className="text-xs font-extrabold text-red-900 dark:text-rose-200">
                    {isRtl
                      ? `سجل الأجزاء التي فشل رفعها (${failedChunkLogs.length})`
                      : `Failed Upload Chunks Log (${failedChunkLogs.length})`}
                  </p>
                  <p className="text-[11px] text-red-700/90">
                    {isRtl
                      ? 'محفوظ محليًا في متصفحك — يمكنك إعادة محاولة رفع كل جزء فاشل بشكل فردي دون إعادة رفع الملف كاملًا.'
                      : 'Saved locally in your browser — retry any failed chunk individually without re-uploading the whole file.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleClearFailedChunkLogs}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-red-200 dark:border-rose-800/70 bg-white dark:bg-slate-900 text-[11px] font-bold text-red-700 dark:text-rose-300 hover:bg-red-100 transition-colors shrink-0"
              >
                <Trash2 className="w-3 h-3" />
                <span>{isRtl ? 'مسح السجل' : 'Clear Log'}</span>
              </button>
            </div>

            <div className="space-y-2 max-h-52 overflow-y-auto pe-1">
              {failedChunkLogs.map((record) => {
                const isRetryingRecord = Boolean(
                  retryingChunkIds[record.id] || retryingChunkIds[record.chunkKey]
                );
                const canRetryNow = Boolean(
                  resolveSlicedChunkForRetry({
                    chunkKey: record.chunkKey,
                    fileIndex: record.fileIndex,
                    fileName: record.fileName,
                    chunkIndex: record.chunkIndex,
                  })
                );
                const timeLabel = formatFailedTimestamp(record.failedAt, isRtl);

                return (
                  <div
                    key={record.id}
                    className="rounded-lg border border-red-200/90 bg-white dark:bg-slate-900 p-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-extrabold text-[#0B1F3A] dark:text-slate-100">
                          {isRtl
                            ? `الجزء ${record.chunkIndex + 1} من ${record.totalChunks}`
                            : `Chunk ${record.chunkIndex + 1}/${record.totalChunks}`}
                        </span>
                        <span className="text-slate-600 dark:text-slate-300 font-semibold truncate max-w-[200px]">
                          {record.fileName}
                        </span>
                        <span className="text-[10px] font-mono-num text-slate-400">
                          {formatChunkBytesLabel(record.chunkSizeBytes)}
                          {timeLabel ? ` · ${timeLabel}` : ''}
                          {record.attempts > 0
                            ? isRtl
                              ? ` · ${record.attempts} محاولات`
                              : ` · ${record.attempts} tries`
                            : ''}
                        </span>
                      </div>
                      <p className="text-[11px] text-red-700 dark:text-rose-300 leading-snug">{record.errorMessage}</p>
                      {!canRetryNow && (
                        <p className="text-[10px] text-amber-700 dark:text-amber-300 font-semibold">
                          {isRtl
                            ? 'أعد اختيار هذا الملف أولاً لتفعيل إعادة رفع الجزء مباشرة.'
                            : 'Re-select this file first to enable direct chunk retry.'}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={loadingStage !== 'idle' || isRetryingRecord}
                        onClick={() => void handleRetrySingleChunk(record)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors disabled:opacity-50 ${
                          canRetryNow
                            ? 'bg-red-700 text-white hover:bg-red-800'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-200'
                        }`}
                      >
                        {isRetryingRecord ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="w-3.5 h-3.5" />
                        )}
                        <span>{isRtl ? 'إعادة رفع الجزء' : 'Retry Chunk'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => removeFailedChunkRecord({ id: record.id })}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-700 hover:bg-red-50 dark:hover:bg-rose-950/50"
                        aria-label={isRtl ? 'حذف من السجل' : 'Remove from log'}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="max-w-5xl mx-auto space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
        <div>
          <p className="text-xs font-semibold text-[#A58032] mb-1">
            {wizardMode === 'quick'
              ? isRtl
                ? 'تحضير سريع بخطوتين · ارفع الصفحة وحدد الصف لتوليد الحصة كاملة فورًا'
                : 'Quick 2-Step Prep · Upload Page & Pick Grade for Instant Generation'
              : step === 'input'
              ? isRtl
                ? 'المرحلة 1 من 2 · بيانات الدرس ورفع المصدر'
                : 'Step 1 of 2 · Lesson Setup & Source Upload'
              : isRtl
              ? 'المرحلة 2 من 2 · مراجعة التحليل المستخرج وتوليد الحزمة'
              : 'Step 2 of 2 · Review Source Analysis & Generate Package'}
          </p>
          <h1 className="text-2xl font-extrabold text-[#0B1F3A] dark:text-slate-100">
            {wizardMode === 'quick'
              ? isRtl
                ? 'المساعد السريع لتحضير الحصة'
                : 'Quick Lesson Prep Assistant'
              : isRtl
              ? 'إنشاء مشروع تعليمي جديد'
              : 'Create New Educational Project'}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {step === 'input' && (
            <div className="flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setWizardMode('quick')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition-colors ${
                  wizardMode === 'quick' ? 'bg-[#0B1F3A] text-white shadow-xs' : 'text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white'
                }`}
              >
                <Zap className={`w-3.5 h-3.5 ${wizardMode === 'quick' ? 'text-[#D8BA75]' : 'text-[#A58032]'}`} />
                <span>{isRtl ? 'تحضير سريع (خطوتان)' : 'Quick Prep (2 Steps)'}</span>
              </button>
              <button
                type="button"
                onClick={() => setWizardMode('detailed')}
                className={`px-3 py-1.5 rounded-md text-xs font-bold transition-colors ${
                  wizardMode === 'detailed' ? 'bg-white dark:bg-slate-900 text-[#0B1F3A] dark:text-slate-100 shadow-xs' : 'text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white'
                }`}
              >
                {isRtl ? 'التحضير المفصّل' : 'Detailed Wizard'}
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            {isRtl ? 'العودة للوحة التحكم' : 'Back to Dashboard'}
          </button>
        </div>
      </div>

      {initialTemplateName && (
        <div className="px-4 py-3 rounded-xl bg-[#F8F3E6] dark:bg-amber-950/30 border border-[#C6A253]/40 text-xs text-[#0B1F3A] dark:text-slate-100 flex items-center justify-between gap-3">
          <span>
            <strong>{isRtl ? 'نموذج العرض المختار: ' : 'Selected Presentation Template: '}</strong>
            {isRtl ? activeTemplatePreset.nameAr : activeTemplatePreset.nameEn}
          </span>
          {onClearTemplate && (
            <button
              type="button"
              onClick={() => {
                onClearTemplate();
                setSelectedDesignConfig(pickNextFreshTemplate([selectedDesignConfig.templateId]).config);
              }}
              className="text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white font-semibold"
            >
              {isRtl ? 'اختيار نموذج آخر' : 'Switch Template'}
            </button>
          )}
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-red-50 dark:bg-rose-950/35 border border-red-200 dark:border-rose-800/70 text-sm text-red-800 dark:text-rose-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3 flex-1 min-w-0">
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-red-600" />
            <span>{error}</span>
          </div>
          {loadingStage === 'idle' && (files.length > 0 || form.rawTextNotes?.trim()) && (
            <button
              type="button"
              onClick={(e) => {
                if (step === 'review') {
                  void handleGenerateFullPackage();
                } else if (wizardMode === 'quick') {
                  void handleQuickGenerate(e);
                } else {
                  void handleAnalyze(e);
                }
              }}
              className="px-3.5 py-1.5 rounded-lg bg-red-700 text-white text-xs font-bold hover:bg-red-800 transition-colors shrink-0"
            >
              {isRtl ? 'إعادة المحاولة الآن' : 'Retry Now'}
            </button>
          )}
        </div>
      )}

      {step === 'input' && wizardMode === 'quick' ? (
        /* Quick 2-Step Lesson Prep Assistant */
        <form onSubmit={handleQuickGenerate} className="space-y-6">
          {/* Step 1: Upload Textbook Page */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-3">
              <span className="w-7 h-7 rounded-lg bg-[#0B1F3A] text-[#D8BA75] font-mono-num text-xs font-extrabold flex items-center justify-center shrink-0">
                1
              </span>
              <div>
                <h2 className="text-base font-bold text-[#0B1F3A] dark:text-slate-100">
                  {isRtl ? 'ارفع صفحة الكتاب أو الصق نص الدرس' : 'Upload Textbook Page or Paste Lesson Text'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isRtl
                    ? 'يدعم صور صفحات الكتاب (JPG / PNG) وملفات PDF مع قراءة تلقائية للنصوص (OCR).'
                    : 'Supports textbook photos (JPG/PNG) and PDFs with automatic OCR.'}
                </p>
              </div>
            </div>

            <div onPaste={handlePasteUpload} className="space-y-3">
              <ConnectivityMonitor
                isRtl={isRtl}
                connectivity={connectivity}
                hasLargeFiles={hasLargeFiles}
                isUploading={loadingStage !== 'idle'}
                isChunkUploading={isChunkUploading}
                isUploadPaused={isUploadPaused}
                hasError={Boolean(error)}
                uploadedChunksCount={chunkProgress ? chunkProgress.uploadedChunks : resumableChunksCount}
                totalChunksCount={chunkProgress ? chunkProgress.totalChunks : totalChunksEstimate}
                onPauseUpload={handlePauseUpload}
                onResumeUpload={handleResumeUpload}
                onManualRetry={files.length > 0 || form.rawTextNotes?.trim() ? triggerManualRetry : undefined}
              />

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-[#C6A253] rounded-xl p-4 sm:p-5 text-center cursor-pointer transition-colors bg-[#F7F9FC]/70">
                  <Upload className="w-6 h-6 text-[#A58032] mb-1.5" />
                  <p className="text-xs sm:text-sm font-bold text-[#0B1F3A] dark:text-slate-100">
                    {preparingFiles
                      ? isRtl
                        ? 'جارٍ تجهيز الملف...'
                        : 'Preparing file...'
                      : isRtl
                      ? 'ملف PDF أو Word'
                      : 'PDF or Word File'}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">PDF · DOCX · TXT</p>
                  <input
                    type="file"
                    multiple
                    accept={FILE_INPUT_ACCEPT}
                    onChange={(e) => {
                      const picked = e.target.files ? Array.from(e.target.files) : [];
                      e.target.value = '';
                      void handleFilesSelected(picked);
                    }}
                    className="hidden"
                  />
                </label>

                <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-[#C6A253] rounded-xl p-4 sm:p-5 text-center cursor-pointer transition-colors bg-[#F7F9FC]/70">
                  <ImageIcon className="w-6 h-6 text-[#0B1F3A] dark:text-slate-100 mb-1.5" />
                  <span className="text-xs sm:text-sm font-bold text-[#0B1F3A] dark:text-slate-100">
                    {isRtl ? 'معرض الصور' : 'Photo Gallery'}
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {isRtl ? 'حتى 10 صور دفعة واحدة · JPG · PNG · HEIC' : 'Up to 10 photos at once · JPG · PNG · HEIC'}
                  </span>
                  <input
                    type="file"
                    multiple
                    accept="image/*"
                    onChange={(e) => {
                      const picked = e.target.files ? Array.from(e.target.files) : [];
                      e.target.value = '';
                      void handleFilesSelected(picked);
                    }}
                    className="hidden"
                  />
                </label>

                <label className="flex flex-col items-center justify-center border-2 border-dashed border-[#C6A253]/70 hover:border-[#0B1F3A] rounded-xl p-4 sm:p-5 text-center cursor-pointer transition-colors bg-[#FBF8F1]">
                  <Camera className="w-6 h-6 text-[#0B1F3A] dark:text-slate-100 mb-1.5" />
                  <span className="text-xs sm:text-sm font-bold text-[#0B1F3A] dark:text-slate-100">
                    {isRtl ? 'تصوير صفحة الكتاب' : 'Take Book Photo'}
                  </span>
                  <span className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                    {isRtl ? 'كاميرا الهاتف مباشرة' : 'Direct mobile camera'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={(e) => {
                      const picked = e.target.files ? Array.from(e.target.files) : [];
                      e.target.value = '';
                      void handleFilesSelected(picked);
                    }}
                    className="hidden"
                  />
                </label>
              </div>

              {files.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {files.map((file, idx) => {
                    const previewKey = `${file.name}_${file.size}_${idx}`;
                    const thumbUrl = filePreviews[previewKey];
                    const kb = Math.max(1, Math.round(file.size / 1024));
                    const sizeLabel = kb >= 1024 ? `${(kb / 1024).toFixed(2)} MB` : `${kb} KB`;
                    const pdfMeta = isPdfFile(file) ? pdfPageMeta[getFileFingerprint(file)] : undefined;
                    return (
                      <div
                        key={previewKey}
                        className="flex flex-col gap-2 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2.5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            {thumbUrl ? (
                              <img
                                src={thumbUrl}
                                alt={file.name}
                                className="w-11 h-11 rounded-lg object-cover border border-slate-200 dark:border-slate-800 shrink-0 bg-white dark:bg-slate-900"
                              />
                            ) : (
                              <div className="w-11 h-11 rounded-lg bg-[#0B1F3A]/5 border border-slate-200 dark:border-slate-800 flex items-center justify-center shrink-0">
                                <FileText className="w-5 h-5 text-[#0B1F3A] dark:text-slate-100" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="font-bold text-[#0B1F3A] dark:text-slate-100 truncate">{file.name}</p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
                                {isRtl ? `ملف ${idx + 1} · ${sizeLabel}` : `File ${idx + 1} · ${sizeLabel}`}
                                {pdfMeta
                                  ? isRtl
                                    ? ` · ${pdfMeta.totalPages} صفحة`
                                    : ` · ${pdfMeta.totalPages} pages`
                                  : ''}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-rose-950/50 shrink-0"
                            aria-label={isRtl ? 'إزالة الملف' : 'Remove file'}
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>

                        {pdfMeta && (
                          <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                            <span className="font-semibold text-[#0B1F3A] dark:text-slate-100">
                              {isRtl ? 'صفحات الدرس للتحليل:' : 'Lesson pages:'}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <label className="text-slate-500 dark:text-slate-400">{isRtl ? 'من' : 'From'}</label>
                              <input
                                type="number"
                                min={1}
                                max={pdfMeta.totalPages}
                                value={pdfMeta.fromPage}
                                onChange={(e) => updatePdfPageSelection(file, 'fromPage', e.target.value)}
                                className="w-14 px-1.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-center font-mono-num font-bold text-[#0B1F3A] dark:text-slate-100"
                              />
                              <label className="text-slate-500 dark:text-slate-400">{isRtl ? 'إلى' : 'To'}</label>
                              <input
                                type="number"
                                min={1}
                                max={pdfMeta.totalPages}
                                value={pdfMeta.toPage}
                                onChange={(e) => updatePdfPageSelection(file, 'toPage', e.target.value)}
                                className="w-14 px-1.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-center font-mono-num font-bold text-[#0B1F3A] dark:text-slate-100"
                              />
                            </div>
                            {pdfMeta.totalPages > DEFAULT_PDF_SLICE_LIMIT && (
                              <p className="w-full text-[10px] text-[#A58032] font-semibold">
                                {isRtl
                                  ? `تم تفعيل التقطيع التلقائي السريع (الصفحات ${pdfMeta.fromPage}–${pdfMeta.toPage} من ${pdfMeta.totalPages}) لمنع بطء الرفع — يمكنك تحديد صفحات درسك بدقة.`
                                  : `Smart fast-trim enabled (pages ${pdfMeta.fromPage}–${pdfMeta.toPage} of ${pdfMeta.totalPages}) for instant upload — adjust to your exact lesson pages.`}
                              </p>
                            )}
                          </div>
                        )}
                        {renderPdfQualityFeedback(file)}
                      </div>
                    );
                  })}
                </div>
              )}

              {files.length > 0 && (
                <div className="mt-4 rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/75 dark:bg-emerald-950/30 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5 flex-1 min-w-[220px]">
                      {loadingStage !== 'idle' ? (
                        <Loader2 className="w-5 h-5 text-[#0B1F3A] dark:text-[#D8BA75] animate-spin shrink-0 mt-0.5" />
                      ) : (
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      )}
                      <div className="space-y-1">
                        <p className="text-xs sm:text-sm font-extrabold text-[#0B1F3A] dark:text-slate-100">
                          {loadingStage === 'analyzing'
                            ? liveProgressMsg
                              ? `1 / 2 · ${liveProgressMsg} (${elapsedSec} ${isRtl ? 'ث' : 's'})`
                              : isRtl
                              ? `1 / 2 · جارٍ قراءة وتحليل ملف الدرس واستخراج المحتوى... (${elapsedSec} ث)`
                              : `1 / 2 · Analyzing lesson file and extracting content... (${elapsedSec}s)`
                            : loadingStage === 'generating'
                            ? liveProgressMsg
                              ? `2 / 2 · ${liveProgressMsg} (${elapsedSec} ${isRtl ? 'ث' : 's'})`
                              : isRtl
                              ? `2 / 2 · جارٍ بناء خطة التحضير والعرض التقديمي والدرس التفاعلي والمسابقة... (${elapsedSec} ث)`
                              : `2 / 2 · Building lesson plan, slides, interactive lesson & competition... (${elapsedSec}s)`
                            : loadingStage === 'saving'
                            ? isRtl
                              ? `جارٍ حفظ الدرس وإظهاره في خانات عرض الدروس... (${elapsedSec} ث)`
                              : `Saving lesson and updating dashboard modules... (${elapsedSec}s)`
                            : isRtl
                            ? 'تم إرفاق الملف بنجاح — اضغط الآن لتحويله إلى الحزمة التعليمية الكاملة'
                            : 'File attached successfully — click below to convert into the full lesson package'}
                        </p>
                        <p className="text-[11px] text-slate-600 dark:text-slate-300">
                          {isRtl
                            ? `الخطوة التالية: يقرأ الذكاء الاصطناعي ملفك ويولّد مباشرة: ${formatRequestedOutputsSummary(requestedOutputs, lang)}.`
                            : `Next step: AI analyzes your file and builds: ${formatRequestedOutputsSummary(requestedOutputs, lang)}.`}
                        </p>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={loadingStage !== 'idle' || isDemoMode || !isOnline}
                      className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[42px] rounded-xl bg-[#0B1F3A] text-white text-xs sm:text-sm font-extrabold hover:bg-[#132E52] transition-colors disabled:opacity-50 shrink-0 shadow-sm"
                    >
                      {loadingStage !== 'idle' ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin text-[#D8BA75]" />
                          <span>{isRtl ? 'جارٍ التحويل...' : 'Converting...'}</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-4 h-4 text-[#D8BA75]" />
                          <span>{isRtl ? 'توليد العناصر المختارة الآن' : 'Generate Selected Outputs Now'}</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-emerald-200/70 dark:border-emerald-800/50 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    {LESSON_OUTPUT_OPTIONS.filter((opt) => requestedOutputs.includes(opt.id)).map((opt) => (
                      <span
                        key={opt.id}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/85 dark:bg-slate-900/75 border border-emerald-200/80 dark:border-emerald-800/60"
                      >
                        {loadingStage !== 'idle' ? (
                          <Loader2 className="w-3 h-3 animate-spin text-[#A58032]" />
                        ) : (
                          <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                        )}
                        <span>{isRtl ? opt.titleAr : opt.titleEn}</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {renderChunkProgressAndErrorLog()}
            </div>

            <textarea
              rows={3}
              value={form.rawTextNotes}
              onChange={(e) => setForm({ ...form, rawTextNotes: e.target.value })}
              placeholder={
                isRtl
                  ? 'أو الصق نص الدرس هنا مباشرة إذا لم يتوفر ملف (اختياري)...'
                  : 'Or paste lesson text directly if no file is attached (optional)...'
              }
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs focus:outline-none focus:border-[#0B1F3A]"
            />
          </section>

          {/* Step 2: Select Exact Deliverables to Generate */}
          <LessonOutputsSelector
            value={requestedOutputs}
            onChange={setRequestedOutputs}
            lang={lang}
            disabled={loadingStage !== 'idle'}
            stepBadge="2"
          />

          {/* Step 3: Pick Grade & Term */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
            <div className="flex items-center gap-3">
              <span className="w-7 h-7 rounded-lg bg-[#0B1F3A] text-[#D8BA75] font-mono-num text-xs font-extrabold flex items-center justify-center shrink-0">
                3
              </span>
              <div>
                <h2 className="text-base font-bold text-[#0B1F3A] dark:text-slate-100">
                  {isRtl ? 'حدد المرحلة والصف الدراسي' : 'Select Stage & Grade Level'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isRtl
                    ? 'يُستنتج عنوان الدرس والأهداف تلقائيًا ويُبنى التحضير (35 دقيقة) وعرض PowerPoint وبنك الأسئلة بضغطة واحدة.'
                    : 'Lesson title, objectives, 35-min prep sheet, PowerPoint deck, and question bank are generated in one click.'}
                </p>
              </div>
            </div>

            {/* Quick Stage Buttons */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {CURRICULUM_STAGES.map((st) => {
                const label = isRtl ? st.labelAr : st.labelEn;
                const active = form.stage === label;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        stage: label,
                        grade: st.gradesAr.includes(prev.grade) || st.gradesEn.includes(prev.grade)
                          ? prev.grade
                          : isRtl
                          ? st.gradesAr[0]
                          : st.gradesEn[0],
                      }))
                    }
                    className={`px-3 py-2.5 rounded-xl border text-xs font-bold transition-colors ${
                      active
                        ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                        : 'bg-[#F7F9FC] dark:bg-slate-950 text-[#0B1F3A] dark:text-slate-100 border-slate-200 dark:border-slate-800 hover:border-[#C6A253]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-[#0B1F3A] dark:text-slate-100 mb-1.5">
                  {form.stage === 'التعليم الحوزوي' || form.stage === 'Hawza (Seminary)'
                    ? isRtl
                      ? 'المستوى الحوزوي (تلقائي من الملف)'
                      : 'Hawza Level (Auto-detected)'
                    : isRtl
                    ? 'الصف الدراسي (تلقائي من الملف)'
                    : 'Grade (Auto-detected)'}
                </label>
                <select
                  value={form.grade}
                  onChange={(e) => {
                    const nextGrade = e.target.value;
                    setForm((prev) => ({
                      ...prev,
                      grade: nextGrade,
                      stage: resolveStageLabelForGrade(nextGrade, prev.stage),
                    }));
                  }}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-semibold focus:outline-none focus:border-[#0B1F3A]"
                >
                  <option value="">
                    {form.stage
                      ? isRtl
                        ? 'تلقائي من ملف الدرس (موصى به) — أو اختر صفًا...'
                        : 'Auto-detect from file (Recommended) — or pick grade...'
                      : isRtl
                      ? 'تلقائي من ملف الدرس (موصى به) — أو اختر صفًا...'
                      : 'Auto-detect from file (Recommended) — or pick grade...'}
                  </option>
                  {form.stage
                    ? getGradesForStage(form.stage, isRtl).map((g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      ))
                    : CURRICULUM_STAGES.map((st) => (
                        <optgroup key={st.id} label={isRtl ? st.labelAr : st.labelEn}>
                          {(isRtl ? st.gradesAr : st.gradesEn).map((g) => (
                            <option key={`${st.id}_${g}`} value={g}>
                              {g}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {isRtl ? 'الفصل الدراسي (اختياري)' : 'Semester (Optional)'}
                </label>
                <select
                  value={form.semester}
                  onChange={(e) => setForm({ ...form, semester: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm focus:outline-none focus:border-[#0B1F3A]"
                >
                  <option value="">{isRtl ? 'الفصل الدراسي الأول (افتراضي)' : 'First Semester (Default)'}</option>
                  {SEMESTERS_LIST.map((sem) => (
                    <option key={sem.id} value={isRtl ? sem.labelAr : sem.labelEn}>
                      {isRtl ? sem.labelAr : sem.labelEn}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {isRtl ? 'المادة (تُستنتج تلقائيًا)' : 'Subject (Auto-detected)'}
                </label>
                <input
                  type="text"
                  value={form.subject}
                  onChange={(e) => setForm({ ...form, subject: e.target.value })}
                  placeholder={isRtl ? 'التربية الدينية (تلقائي)' : 'Religious Education (Auto)'}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm focus:outline-none focus:border-[#0B1F3A]"
                />
              </div>
            </div>

            {/* Pre-Prep Per-Teacher Lesson Duration Selector */}
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-1.5 text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100">
                  <Clock className="w-4 h-4 text-[#A58032] dark:text-[#D8BA75]" />
                  <span>
                    {isRtl
                      ? 'تحديد مدة الحصة المعتمدة قبل البدء بالتحضير (بالدقائق)'
                      : 'Set Approved Class Duration Before Preparing (Minutes)'}
                  </span>
                </label>
                {onSaveDefaultDuration && (
                  form.durationMinutes === clampLessonDuration(defaultDuration, 35) ||
                  savedDefaultDurationFeedback === form.durationMinutes ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>
                        {isRtl
                          ? `المدة الافتراضية لحسابك (${form.durationMinutes} د)`
                          : `Saved as your default (${form.durationMinutes}m)`}
                      </span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={savingDefaultDuration}
                      onClick={() => void handleSaveAsTeacherDefault()}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#C6A253] bg-[#F8F3E6] dark:bg-amber-950/30 text-[11px] font-bold text-[#0B1F3A] dark:text-amber-200 hover:bg-[#F1E6CC] dark:hover:bg-amber-950/50 transition-colors disabled:opacity-50"
                    >
                      {savingDefaultDuration ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Check className="w-3 h-3 text-[#A58032] dark:text-[#D8BA75]" />
                      )}
                      <span>
                        {isRtl
                          ? `اعتماد ${form.durationMinutes} د كمدة افتراضية لحسابي`
                          : `Save ${form.durationMinutes}m as my default`}
                      </span>
                    </button>
                  )
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {LESSON_DURATION_PRESETS.map((min) => (
                    <button
                      key={min}
                      type="button"
                      onClick={() => {
                        setCustomDuration(false);
                        applyWizardDuration(min);
                      }}
                      className={`px-3 py-2 min-h-[38px] rounded-lg text-xs font-bold font-mono-num tabular-nums border transition-colors ${
                        form.durationMinutes === min
                          ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-[#C6A253]'
                      }`}
                    >
                      {min} {isRtl ? 'د' : 'm'}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={MIN_LESSON_DURATION}
                    max={MAX_LESSON_DURATION}
                    value={durationDraftInput}
                    onChange={(e) => {
                      setDurationDraftInput(e.target.value);
                      const parsed = Number(e.target.value);
                      if (Number.isFinite(parsed) && parsed >= MIN_LESSON_DURATION && parsed <= MAX_LESSON_DURATION) {
                        durationTouchedByUserRef.current = true;
                        setForm((prev) => ({ ...prev, durationMinutes: Math.round(parsed) }));
                      }
                    }}
                    onBlur={() => {
                      applyWizardDuration(Number(durationDraftInput) || form.durationMinutes);
                    }}
                    aria-label={isRtl ? 'مدة مخصصة بالدقائق' : 'Custom duration in minutes'}
                    className="w-24 px-3 py-2 min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono-num tabular-nums font-bold text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[#0B1F3A]"
                  />
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {isRtl ? 'دقيقة (10–240)' : 'min (10–240)'}
                  </span>
                </div>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {isRtl
                  ? 'سيتم توزيع جميع خطوات جدول التحضير تلقائيًا وفق هذه المدة، ويمكنك تعديلها في أي وقت بعد الإنشاء.'
                  : 'All lesson preparation steps will be timed to match this duration, and you can still change it anytime later.'}
              </p>
            </div>
          </section>

          {/* Step 3: Pick a Different Presentation Template Model */}
          <PresentationTemplatePicker
            selectedTemplateId={selectedDesignConfig.templateId}
            onSelectTemplate={(preset) => setSelectedDesignConfig(preset.config)}
            isRtl={isRtl}
            mode="wizard"
            autoVaryEnabled={autoVaryTemplate}
            onToggleAutoVary={handleToggleAutoVaryTemplate}
          />

          {/* Inline Error Alert near Action Button (so mobile users see errors immediately) */}
          {error && (
            <div
              ref={errorAlertRef}
              className="p-4 rounded-xl bg-red-50 dark:bg-rose-950/35 border border-red-200 dark:border-rose-800/70 text-xs sm:text-sm text-red-800 dark:text-rose-200 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-start gap-2.5 flex-1 min-w-0">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                <span>{error}</span>
              </div>
              {loadingStage === 'idle' && (files.length > 0 || form.rawTextNotes?.trim()) && (
                <button
                  type="submit"
                  className="px-3.5 py-1.5 rounded-lg bg-red-700 text-white text-xs font-bold hover:bg-red-800 transition-colors shrink-0"
                >
                  {resumableChunksCount > 0
                    ? isRtl
                      ? 'استكمال الرفع وإعادة المحاولة'
                      : 'Resume & Retry'
                    : isRtl
                    ? 'إعادة المحاولة الآن'
                    : 'Retry Now'}
                </button>
              )}
            </div>
          )}

          {/* One-Click Generate Action + Live 2-Phase Progress */}
          <div className="bg-[#FFFDF8] border border-[#C6A253]/50 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1.5 flex-1 min-w-[220px]">
              <p className="font-extrabold text-[#0B1F3A] dark:text-slate-100">
                {loadingStage === 'analyzing'
                  ? liveProgressMsg
                    ? `1 / 2 · ${liveProgressMsg} (${elapsedSec} ${isRtl ? 'ث' : 's'})`
                    : isRtl
                    ? `1 / 2 · جارٍ قراءة وتحليل ملف الدرس واستخراج الأهداف... (${elapsedSec} ث)`
                    : `1 / 2 · Analyzing lesson file and extracting objectives... (${elapsedSec}s)`
                  : loadingStage === 'generating'
                  ? liveProgressMsg
                    ? `2 / 2 · ${liveProgressMsg} (${elapsedSec} ${isRtl ? 'ث' : 's'})`
                    : isRtl
                    ? `2 / 2 · جارٍ بناء نموذج التحضير وعرض PowerPoint والأسئلة التفاعلية... (${elapsedSec} ث)`
                    : `2 / 2 · Building lesson plan, PowerPoint deck, and questions... (${elapsedSec}s)`
                  : loadingStage === 'saving'
                  ? isRtl
                    ? `جارٍ حفظ المشروع وفتح مساحة العمل... (${elapsedSec} ث)`
                    : `Saving project and opening workspace... (${elapsedSec}s)`
                  : isRtl
                  ? `سيتم توليد: ${formatRequestedOutputsSummary(requestedOutputs, lang)}`
                  : `Will generate: ${formatRequestedOutputsSummary(requestedOutputs, lang)}`}
              </p>
              {chunkProgress && loadingStage === 'analyzing' && (
                <div className="space-y-1">
                  <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                    <div
                      className="h-full bg-[#0B1F3A] transition-all duration-300"
                      style={{ width: `${Math.max(4, chunkProgress.percent)}%` }}
                    />
                  </div>
                  <p className="text-[11px] font-mono-num text-slate-600 dark:text-slate-300">
                    {isRtl
                      ? `الرفع المجزّأ الآمن: ${chunkProgress.uploadedChunks} / ${chunkProgress.totalChunks} أجزاء (${chunkProgress.percent}%)`
                      : `Resumable chunk upload: ${chunkProgress.uploadedChunks}/${chunkProgress.totalChunks} (${chunkProgress.percent}%)`}
                  </p>
                </div>
              )}
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {loadingStage !== 'idle' && elapsedSec >= 15
                  ? isRtl
                    ? 'قناة الرفع المستمر نشطة لضمان اكتمال تحليل ملفات PDF والصور دون انقطاع.'
                    : 'Streaming keepalive channel is active so PDF and image analysis completes smoothly without timeouts.'
                  : isRtl
                  ? 'يمكنك تعديل أي تفصيل أو استخدام التحضير المفصّل في أي وقت.'
                  : 'You can edit any generated item immediately after creation.'}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {loadingStage !== 'idle' && loadingStage !== 'saving' && (
                <button
                  type="button"
                  onClick={handleCancelActiveRequest}
                  className="px-3.5 py-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  {isRtl ? 'إلغاء' : 'Cancel'}
                </button>
              )}
              <button
                type="submit"
                disabled={loadingStage !== 'idle' || preparingFiles}
                className="flex items-center gap-2 px-6 py-3 rounded-xl bg-[#0B1F3A] text-white text-sm font-extrabold hover:bg-[#132C4E] transition-colors disabled:opacity-60"
              >
                {preparingFiles ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-[#D8BA75]" />
                    <span>{isRtl ? 'جارٍ تجهيز الملفات...' : 'Preparing files...'}</span>
                  </>
                ) : loadingStage !== 'idle' ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-[#D8BA75]" />
                    <span>
                      {loadingStage === 'analyzing'
                        ? isRtl
                          ? 'جارٍ التحليل (1/2)...'
                          : 'Analyzing (1/2)...'
                        : loadingStage === 'saving'
                        ? isRtl
                          ? 'جارٍ الحفظ...'
                          : 'Saving...'
                        : isRtl
                        ? 'جارٍ التوليد (2/2)...'
                        : 'Generating (2/2)...'}
                    </span>
                  </>
                ) : (
                  <>
                    <Zap className="w-4 h-4 text-[#D8BA75]" />
                    <span>{isRtl ? 'توليد الحصة كاملة الآن' : 'Generate Complete Lesson Now'}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      ) : step === 'input' ? (
        <form onSubmit={handleAnalyze} className="space-y-8">
          {/* File Upload Zone */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div>
              <h2 className="text-base font-bold text-[#0B1F3A] dark:text-slate-100">
                {isRtl ? 'رفع ملف الدرس (PDF، صور صفحات الكتاب، أو مستند نصي)' : 'Upload Lesson Source (PDF, Book Photos, or Text)'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {isRtl
                  ? 'يدعم استخراج النص والـ OCR للملفات المصورة وتحليل الجداول والرسوم · الحد الأقصى 20 ميجابايت لكل ملف (حتى 10 صور/ملفات دفعة واحدة).'
                  : 'Supports text extraction, OCR for scanned pages, tables & diagrams · Up to 20MB per file (max 10 images/files at once).'}
              </p>
            </div>

            <div onPaste={handlePasteUpload} className="space-y-3">
              <ConnectivityMonitor
                isRtl={isRtl}
                connectivity={connectivity}
                hasLargeFiles={hasLargeFiles}
                isUploading={loadingStage !== 'idle'}
                isChunkUploading={isChunkUploading}
                isUploadPaused={isUploadPaused}
                hasError={Boolean(error)}
                uploadedChunksCount={chunkProgress ? chunkProgress.uploadedChunks : resumableChunksCount}
                totalChunksCount={chunkProgress ? chunkProgress.totalChunks : totalChunksEstimate}
                onPauseUpload={handlePauseUpload}
                onResumeUpload={handleResumeUpload}
                onManualRetry={files.length > 0 || form.rawTextNotes?.trim() ? triggerManualRetry : undefined}
              />

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-[#C6A253] rounded-xl p-5 text-center cursor-pointer transition-colors bg-[#F7F9FC]/60">
                  <Upload className="w-7 h-7 text-[#A58032] mb-2" />
                  <p className="text-xs sm:text-sm font-bold text-[#0B1F3A] dark:text-slate-100">
                    {preparingFiles
                      ? isRtl
                        ? 'جارٍ تجهيز الملف...'
                        : 'Preparing file...'
                      : isRtl
                      ? 'اختيار PDF أو Word'
                      : 'Choose PDF or Word'}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">PDF · DOCX · TXT · MD</p>
                  <input
                    type="file"
                    multiple
                    accept={FILE_INPUT_ACCEPT}
                    onChange={(e) => {
                      const picked = e.target.files ? Array.from(e.target.files) : [];
                      e.target.value = '';
                      void handleFilesSelected(picked);
                    }}
                    className="hidden"
                  />
                </label>

                <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-[#C6A253] rounded-xl p-5 text-center cursor-pointer transition-colors bg-[#F7F9FC]/60">
                  <ImageIcon className="w-7 h-7 text-[#0B1F3A] dark:text-slate-100 mb-2" />
                  <span className="text-xs sm:text-sm font-bold text-[#0B1F3A] dark:text-slate-100">
                    {isRtl ? 'اختيار من معرض الصور' : 'Pick from Gallery'}
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {isRtl ? 'حتى 10 صور دفعة واحدة · JPG · PNG · HEIC' : 'Up to 10 photos at once · JPG · PNG · HEIC'}
                  </span>
                  <input
                    type="file"
                    multiple
                    accept="image/*"
                    onChange={(e) => {
                      const picked = e.target.files ? Array.from(e.target.files) : [];
                      e.target.value = '';
                      void handleFilesSelected(picked);
                    }}
                    className="hidden"
                  />
                </label>

                <label className="flex flex-col items-center justify-center border-2 border-dashed border-[#C6A253]/70 hover:border-[#0B1F3A] rounded-xl p-5 text-center cursor-pointer transition-colors bg-[#FBF8F1]">
                  <Camera className="w-7 h-7 text-[#0B1F3A] dark:text-slate-100 mb-2" />
                  <span className="text-xs sm:text-sm font-bold text-[#0B1F3A] dark:text-slate-100">
                    {isRtl ? 'التقاط صورة بالكاميرا' : 'Capture with Camera'}
                  </span>
                  <span className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                    {isRtl ? 'مثالي لصفحات الكتاب الورقي' : 'Ideal for printed textbook pages'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={(e) => {
                      const picked = e.target.files ? Array.from(e.target.files) : [];
                      e.target.value = '';
                      void handleFilesSelected(picked);
                    }}
                    className="hidden"
                  />
                </label>
              </div>

              {files.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {files.map((file, idx) => {
                    const previewKey = `${file.name}_${file.size}_${idx}`;
                    const thumbUrl = filePreviews[previewKey];
                    const kb = Math.max(1, Math.round(file.size / 1024));
                    const sizeLabel = kb >= 1024 ? `${(kb / 1024).toFixed(2)} MB` : `${kb} KB`;
                    const pdfMeta = isPdfFile(file) ? pdfPageMeta[getFileFingerprint(file)] : undefined;
                    return (
                      <div
                        key={previewKey}
                        className="flex flex-col gap-2 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2.5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            {thumbUrl ? (
                              <img
                                src={thumbUrl}
                                alt={file.name}
                                className="w-11 h-11 rounded-lg object-cover border border-slate-200 dark:border-slate-800 shrink-0 bg-white dark:bg-slate-900"
                              />
                            ) : (
                              <div className="w-11 h-11 rounded-lg bg-[#0B1F3A]/5 border border-slate-200 dark:border-slate-800 flex items-center justify-center shrink-0">
                                <FileText className="w-5 h-5 text-[#0B1F3A] dark:text-slate-100" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="font-bold text-[#0B1F3A] dark:text-slate-100 truncate">{file.name}</p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
                                {isRtl ? `ملف ${idx + 1} · ${sizeLabel}` : `File ${idx + 1} · ${sizeLabel}`}
                                {pdfMeta
                                  ? isRtl
                                    ? ` · ${pdfMeta.totalPages} صفحة`
                                    : ` · ${pdfMeta.totalPages} pages`
                                  : ''}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-rose-950/50 shrink-0"
                            aria-label={isRtl ? 'إزالة الملف' : 'Remove file'}
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>

                        {pdfMeta && (
                          <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                            <span className="font-semibold text-[#0B1F3A] dark:text-slate-100">
                              {isRtl ? 'صفحات الدرس للتحليل:' : 'Lesson pages:'}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <label className="text-slate-500 dark:text-slate-400">{isRtl ? 'من' : 'From'}</label>
                              <input
                                type="number"
                                min={1}
                                max={pdfMeta.totalPages}
                                value={pdfMeta.fromPage}
                                onChange={(e) => updatePdfPageSelection(file, 'fromPage', e.target.value)}
                                className="w-14 px-1.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-center font-mono-num font-bold text-[#0B1F3A] dark:text-slate-100"
                              />
                              <label className="text-slate-500 dark:text-slate-400">{isRtl ? 'إلى' : 'To'}</label>
                              <input
                                type="number"
                                min={1}
                                max={pdfMeta.totalPages}
                                value={pdfMeta.toPage}
                                onChange={(e) => updatePdfPageSelection(file, 'toPage', e.target.value)}
                                className="w-14 px-1.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-center font-mono-num font-bold text-[#0B1F3A] dark:text-slate-100"
                              />
                            </div>
                            {pdfMeta.totalPages > DEFAULT_PDF_SLICE_LIMIT && (
                              <p className="w-full text-[10px] text-[#A58032] font-semibold">
                                {isRtl
                                  ? `تم تفعيل التقطيع التلقائي السريع (الصفحات ${pdfMeta.fromPage}–${pdfMeta.toPage} من ${pdfMeta.totalPages}) لمنع بطء الرفع — يمكنك تحديد صفحات درسك بدقة.`
                                  : `Smart fast-trim enabled (pages ${pdfMeta.fromPage}–${pdfMeta.toPage} of ${pdfMeta.totalPages}) for instant upload — adjust to your exact lesson pages.`}
                              </p>
                            )}
                          </div>
                        )}
                        {renderPdfQualityFeedback(file)}
                      </div>
                    );
                  })}
                </div>
              )}

              {renderChunkProgressAndErrorLog()}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {isRtl ? 'أو الصق محتوى الدرس النصي / ملاحظات إضافية (اختياري)' : 'Or paste lesson text / notes directly (Optional)'}
              </label>
              <textarea
                rows={4}
                value={form.rawTextNotes}
                onChange={(e) => setForm({ ...form, rawTextNotes: e.target.value })}
                placeholder={
                  isRtl
                    ? 'يمكنك لصق فقرات الدرس هنا إذا لم يتوفر ملف PDF، أو إضافة توجيهات خاصة للذكاء الاصطناعي...'
                    : 'Paste lesson content here if no file is attached, or add custom instructions...'
                }
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 text-sm focus:outline-none focus:border-[#0B1F3A]"
              />
            </div>
          </section>

          {/* Lesson Metadata Form */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
            <div>
              <h2 className="text-base font-bold text-[#0B1F3A] dark:text-slate-100">
                {isRtl ? 'بيانات الدرس والتصميم التربوي' : 'Lesson Metadata & Pedagogical Settings'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {isRtl
                  ? 'يمكنك ترك الحقول الاختيارية فارغة، وسيستنتجها المعلّم الذكي تلقائيًا من الملف ويعرضها لك للمراجعة.'
                  : 'Optional fields may be left blank; SMART TEACHER AI will infer them from your source file for your review.'}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {isRtl ? 'عنوان الدرس (يُستنتج تلقائيًا إن تُرك فارغًا)' : 'Lesson Title (auto-inferred if empty)'}
                </label>
                <input
                  type="text"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder={isRtl ? 'مثال: قوانين نيوتن للحركة' : 'e.g. Newton Laws of Motion'}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 text-sm focus:outline-none focus:border-[#0B1F3A]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {isRtl ? 'المادة الدراسية' : 'Subject'}
                </label>
                <input
                  type="text"
                  value={form.subject}
                  onChange={(e) => setForm({ ...form, subject: e.target.value })}
                  placeholder={isRtl ? 'العلوم، الرياضيات، اللغة العربية، التربية الإسلامية...' : 'Science, Math, Arabic, History...'}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 text-sm focus:outline-none focus:border-[#0B1F3A]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {isRtl ? 'المرحلة الدراسية' : 'Educational Stage'}
                </label>
                <select
                  value={form.stage}
                  onChange={(e) => {
                    const nextStage = e.target.value;
                    const stageGrades = nextStage ? getGradesForStage(nextStage, isRtl) : [];
                    setForm((prev) => ({
                      ...prev,
                      stage: nextStage,
                      grade:
                        !nextStage || stageGrades.includes(prev.grade)
                          ? prev.grade
                          : stageGrades[0] || '',
                    }));
                  }}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 text-sm bg-white dark:bg-slate-900 focus:outline-none focus:border-[#0B1F3A]"
                >
                  <option value="">{isRtl ? 'استنتاج تلقائي' : 'Auto-detect'}</option>
                  {CURRICULUM_STAGES.map((st) => (
                    <option key={st.id} value={isRtl ? st.labelAr : st.labelEn}>
                      {isRtl ? st.labelAr : st.labelEn}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {form.stage === 'التعليم الحوزوي' || form.stage === 'Hawza (Seminary)'
                    ? isRtl
                      ? 'المستوى الحوزوي'
                      : 'Hawza Level'
                    : isRtl
                    ? 'الصف الدراسي'
                    : 'Grade'}
                </label>
                <select
                  value={form.grade}
                  onChange={(e) => {
                    const nextGrade = e.target.value;
                    setForm((prev) => ({
                      ...prev,
                      grade: nextGrade,
                      stage: resolveStageLabelForGrade(nextGrade, prev.stage),
                    }));
                  }}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 text-sm bg-white dark:bg-slate-900 focus:outline-none focus:border-[#0B1F3A]"
                >
                  <option value="">
                    {form.stage
                      ? isRtl
                        ? 'اختر الصف / المستوى...'
                        : 'Select grade / level...'
                      : isRtl
                      ? 'استنتاج تلقائي أو اختر الصف'
                      : 'Auto-detect or select grade'}
                  </option>
                  {form.stage
                    ? getGradesForStage(form.stage, isRtl).map((g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      ))
                    : CURRICULUM_STAGES.map((st) => (
                        <optgroup key={st.id} label={isRtl ? st.labelAr : st.labelEn}>
                          {(isRtl ? st.gradesAr : st.gradesEn).map((g) => (
                            <option key={`${st.id}_${g}`} value={g}>
                              {g}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {isRtl ? 'الفصل الدراسي' : 'Semester'}
                </label>
                <select
                  value={form.semester}
                  onChange={(e) => setForm({ ...form, semester: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 text-sm bg-white dark:bg-slate-900 focus:outline-none focus:border-[#0B1F3A]"
                >
                  <option value="">{isRtl ? 'اختر الفصل الدراسي' : 'Select semester'}</option>
                  {SEMESTERS_LIST.map((sem) => (
                    <option key={sem.id} value={isRtl ? sem.labelAr : sem.labelEn}>
                      {isRtl ? sem.labelAr : sem.labelEn}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {isRtl ? 'مدة الحصة المعتمدة (بالدقائق)' : 'Approved Class Duration (minutes)'}
                  </label>
                  {onSaveDefaultDuration && (
                    form.durationMinutes === clampLessonDuration(defaultDuration, 35) ||
                    savedDefaultDurationFeedback === form.durationMinutes ? (
                      <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                        {isRtl ? 'مدتك الافتراضية ✓' : 'Your default ✓'}
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={savingDefaultDuration}
                        onClick={() => void handleSaveAsTeacherDefault()}
                        className="text-[11px] font-bold text-[#A58032] dark:text-[#D8BA75] hover:underline disabled:opacity-50"
                      >
                        {isRtl ? `حفظ (${form.durationMinutes} د) كافتراضي لي` : `Save (${form.durationMinutes}m) as default`}
                      </button>
                    )
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {LESSON_DURATION_PRESETS.map((min) => (
                    <button
                      key={min}
                      type="button"
                      onClick={() => {
                        setCustomDuration(false);
                        applyWizardDuration(min);
                      }}
                      className={`px-2.5 py-2 rounded-lg text-xs font-semibold font-mono-num tabular-nums border transition-colors ${
                        !customDuration && form.durationMinutes === min
                          ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {min}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setCustomDuration((prev) => !prev)}
                    className={`px-2.5 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                      customDuration || !LESSON_DURATION_PRESETS.includes(form.durationMinutes as (typeof LESSON_DURATION_PRESETS)[number])
                        ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {isRtl ? 'مخصص' : 'Custom'}
                  </button>
                </div>
                {(customDuration || !LESSON_DURATION_PRESETS.includes(form.durationMinutes as (typeof LESSON_DURATION_PRESETS)[number])) && (
                  <input
                    type="number"
                    min={MIN_LESSON_DURATION}
                    max={MAX_LESSON_DURATION}
                    value={durationDraftInput}
                    onChange={(e) => {
                      setDurationDraftInput(e.target.value);
                      const parsed = Number(e.target.value);
                      if (Number.isFinite(parsed) && parsed >= MIN_LESSON_DURATION && parsed <= MAX_LESSON_DURATION) {
                        durationTouchedByUserRef.current = true;
                        setForm((prev) => ({ ...prev, durationMinutes: Math.round(parsed) }));
                      }
                    }}
                    onBlur={() => applyWizardDuration(Number(durationDraftInput) || form.durationMinutes)}
                    className="mt-1.5 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-sm font-mono-num tabular-nums"
                  />
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {isRtl ? 'مستوى الطلاب' : 'Student Level'}
                </label>
                <select
                  value={form.studentLevel}
                  onChange={(e) => setForm({ ...form, studentLevel: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 text-sm bg-white dark:bg-slate-900"
                >
                  <option value={isRtl ? 'تأسيسي / مبتدئ' : 'Foundational'}>{isRtl ? 'تأسيسي / مبتدئ' : 'Foundational'}</option>
                  <option value={isRtl ? 'متوسط' : 'Intermediate'}>{isRtl ? 'متوسط' : 'Intermediate'}</option>
                  <option value={isRtl ? 'متقدم / موهوبين' : 'Advanced / Gifted'}>{isRtl ? 'متقدم / موهوبين' : 'Advanced / Gifted'}</option>
                  <option value={isRtl ? 'متفاوت المستويات' : 'Mixed Ability'}>{isRtl ? 'متفاوت المستويات' : 'Mixed Ability'}</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {isRtl ? 'لغة المحتوى المولّد' : 'Content Language'}
                </label>
                <select
                  value={form.language}
                  onChange={(e) => setForm({ ...form, language: e.target.value as AppLanguage })}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 text-sm bg-white dark:bg-slate-900"
                >
                  <option value="ar">العربية (RTL)</option>
                  <option value="en">English (LTR)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {isRtl ? 'نوع الدرس' : 'Lesson Type'}
                </label>
                <input
                  type="text"
                  value={form.lessonType}
                  onChange={(e) => setForm({ ...form, lessonType: e.target.value })}
                  placeholder={isRtl ? 'شرح مفاهيمي، تطبيقي، مراجعة، عملي...' : 'Conceptual, Lab, Review, Skills...'}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {isRtl ? `عدد الشرائح المطلوب (${form.requestedSlides})` : `Requested Slides (${form.requestedSlides})`}
                </label>
                <input
                  type="range"
                  min={12}
                  max={26}
                  value={Math.max(12, form.requestedSlides)}
                  onChange={(e) => setForm({ ...form, requestedSlides: Number(e.target.value) })}
                  className="w-full accent-[#0B1F3A] mt-2"
                />
                <div className="flex justify-between text-[11px] text-slate-400 font-mono-num">
                  <span>12</span>
                  <span>18</span>
                  <span>26</span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  {isRtl
                    ? 'عرض متقدم وشامل لكل ما ورد في الدرس مع الإنفوغرافيك والجداول والتوجيه البصري'
                    : 'Comprehensive deck covering every lesson detail with infographics, tables & visual direction'}
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {isRtl ? 'مستوى التفاعل' : 'Interactivity Level'}
                </label>
                <select
                  value={form.interactivityLevel}
                  onChange={(e) => setForm({ ...form, interactivityLevel: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 text-sm bg-white dark:bg-slate-900"
                >
                  <option value={isRtl ? 'متوسط' : 'Moderate'}>{isRtl ? 'متوسط (عرض وأسئلة سريعة)' : 'Moderate'}</option>
                  <option value={isRtl ? 'عالي' : 'High'}>{isRtl ? 'عالي (أنشطة ومسابقات وسحب وإفلات)' : 'High (Games, Quizzes, Drag & Drop)'}</option>
                  <option value={isRtl ? 'مكثّف للسبورة الذكية' : 'Intensive Smartboard'}>{isRtl ? 'مكثّف للسبورة الذكية' : 'Intensive Smartboard'}</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {isRtl ? 'أسلوب التدريس المفضل' : 'Preferred Teaching Style'}
                </label>
                <input
                  type="text"
                  value={form.teachingStyle}
                  onChange={(e) => setForm({ ...form, teachingStyle: e.target.value })}
                  placeholder={isRtl ? 'التعلم النشط، الاستقصاء، حل المشكلات...' : 'Active Learning, Inquiry, PBL...'}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 text-sm"
                />
              </div>
            </div>
          </section>

          {/* Presentation Template Model Selector in Detailed Mode */}
          <PresentationTemplatePicker
            selectedTemplateId={selectedDesignConfig.templateId}
            onSelectTemplate={(preset) => setSelectedDesignConfig(preset.config)}
            isRtl={isRtl}
            mode="wizard"
            autoVaryEnabled={autoVaryTemplate}
            onToggleAutoVary={handleToggleAutoVaryTemplate}
          />

          {/* Inline Error Alert near Action Button in Detailed Mode (visible without scrolling up) */}
          {error && (
            <div
              ref={errorAlertRef}
              className="p-4 rounded-xl bg-red-50 dark:bg-rose-950/35 border border-red-200 dark:border-rose-800/70 text-xs sm:text-sm text-red-800 dark:text-rose-200 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-start gap-2.5 flex-1 min-w-0">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                <span>{error}</span>
              </div>
              {loadingStage === 'idle' && (files.length > 0 || form.rawTextNotes?.trim()) && (
                <button
                  type="submit"
                  className="px-3.5 py-1.5 rounded-lg bg-red-700 text-white text-xs font-bold hover:bg-red-800 transition-colors shrink-0"
                >
                  {resumableChunksCount > 0
                    ? isRtl
                      ? 'استكمال الرفع وإعادة المحاولة'
                      : 'Resume & Retry'
                    : isRtl
                    ? 'إعادة المحاولة الآن'
                    : 'Retry Now'}
                </button>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            {loadingStage === 'analyzing' ? (
              <div className="flex-1 min-w-[220px] px-4 py-2.5 rounded-xl bg-[#FFFDF8] border border-[#C6A253]/50 text-xs space-y-1.5">
                <p className="font-bold text-[#0B1F3A] dark:text-slate-100">
                  {liveProgressMsg
                    ? `${liveProgressMsg} (${elapsedSec} ${isRtl ? 'ث' : 's'})`
                    : isRtl
                    ? `جارٍ قراءة وتحليل ملف الدرس... (${elapsedSec} ث)`
                    : `Reading and analyzing lesson file... (${elapsedSec}s)`}
                </p>
                {chunkProgress && (
                  <div className="space-y-1">
                    <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                      <div
                        className="h-full bg-[#0B1F3A] transition-all duration-300"
                        style={{ width: `${Math.max(4, chunkProgress.percent)}%` }}
                      />
                    </div>
                    <p className="text-[11px] font-mono-num text-slate-600 dark:text-slate-300">
                      {isRtl
                        ? `الرفع المجزّأ الآمن: ${chunkProgress.uploadedChunks} / ${chunkProgress.totalChunks} أجزاء (${chunkProgress.percent}%)`
                        : `Resumable chunk upload: ${chunkProgress.uploadedChunks}/${chunkProgress.totalChunks} (${chunkProgress.percent}%)`}
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <div />
            )}
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={loadingStage === 'analyzing' ? handleCancelActiveRequest : onCancel}
                className="px-5 py-2.5 text-sm font-semibold text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {isRtl ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={loadingStage !== 'idle' || preparingFiles}
                className="flex items-center gap-2 px-6 py-2.5 bg-[#0B1F3A] text-white text-sm font-semibold rounded-lg hover:bg-[#132C4E] transition-colors disabled:opacity-60"
              >
                {preparingFiles ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-[#D8BA75]" />
                    <span>{isRtl ? 'جارٍ تجهيز الملفات...' : 'Preparing files...'}</span>
                  </>
                ) : loadingStage === 'analyzing' ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-[#D8BA75]" />
                    <span>{isRtl ? 'جارٍ قراءة وتحليل المصدر...' : 'Analyzing source...'}</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4 text-[#D8BA75]" />
                    <span>{isRtl ? 'تحليل المصدر ومراجعة المخرجات' : 'Analyze Source & Review'}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      ) : (
        /* Step 2: Review Extracted Source Analysis Before Full Package Generation */
        analysis && (
          <div className="space-y-6">
            {analysis.isReligiousSubject && (
              <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/70 text-sm text-amber-900 dark:text-amber-200 flex items-start gap-3">
                <ShieldAlert className="w-5 h-5 text-amber-700 dark:text-amber-300 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">
                    {isRtl ? 'تفعيل بروتوكول التحقق للمواد الدينية' : 'Religious Content Verification Protocol Active'}
                  </p>
                  <p className="text-xs mt-1 leading-relaxed">
                    {isRtl
                      ? 'تم تقييد التوليد بالالتزام التام بالنصوص الواردة في المصدر دون اختلاق آيات أو أحاديث أو أحكام. يرجى مراجعة الشواهد المقتبسة أدناه قبل الاعتماد.'
                      : 'Strict source-fidelity mode active. Sacred texts and citations are never fabricated; please verify all quoted passages below.'}
                  </p>
                </div>
              </div>
            )}

            {/* Editable Inferred Metadata Review & Extraction Telemetry */}
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-[#0B1F3A] dark:text-slate-100">
                    {isRtl ? 'مراجعة البيانات المستنتجة من المصدر' : 'Review Inferred Lesson Metadata'}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {isRtl
                      ? 'تم تنظيم محتوى الدرس في بنية JSON موثّقة بأرقام الصفحات مع تمييز نصوص المصدر عن المقترحات.'
                      : 'Source content has been extracted into structured page-referenced JSON.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowJsonInspector((prev) => !prev)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-semibold text-[#0B1F3A] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Code2 className="w-3.5 h-3.5 text-[#A58032]" />
                    <span>{showJsonInspector ? (isRtl ? 'إخفاء بنية JSON' : 'Hide JSON') : isRtl ? 'عرض بنية JSON' : 'Inspect JSON'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadJson}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-semibold text-[#0B1F3A] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Download className="w-3.5 h-3.5 text-[#0B1F3A] dark:text-slate-100" />
                    <span>{isRtl ? 'تنزيل JSON' : 'Export JSON'}</span>
                  </button>
                </div>
              </div>

              {/* Extraction Summary Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#F7F9FC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 text-xs">
                <div>
                  <p className="text-slate-500 dark:text-slate-400">{isRtl ? 'نوع المصدر المكتشف' : 'Detected Source'}</p>
                  <p className="font-bold text-[#0B1F3A] dark:text-slate-100 mt-0.5 flex items-center gap-1.5">
                    <ScanText className="w-3.5 h-3.5 text-[#A58032]" />
                    <span>
                      {analysis.sourceTypeDetected === 'scanned_pdf'
                        ? isRtl ? 'PDF مصوّر (OCR)' : 'Scanned PDF (OCR)'
                        : analysis.sourceTypeDetected === 'image_ocr'
                        ? isRtl ? 'صور صفحات (OCR)' : 'Image OCR'
                        : analysis.sourceTypeDetected === 'text_pdf'
                        ? isRtl ? 'PDF نصي' : 'Text PDF'
                        : analysis.sourceTypeDetected === 'mixed'
                        ? isRtl ? 'مختلط (نص + صور)' : 'Mixed (Text + OCR)'
                        : isRtl ? 'مستند نصي' : 'Text Document'}
                    </span>
                  </p>
                </div>
                <div>
                  <p className="text-slate-500 dark:text-slate-400">{isRtl ? 'الصفحات المحلّلة' : 'Analyzed Pages'}</p>
                  <p className="font-bold font-mono-num text-[#0B1F3A] dark:text-slate-100 mt-0.5">{analysis.pageCountEstimate}</p>
                </div>
                <div>
                  <p className="text-slate-500 dark:text-slate-400">{isRtl ? 'الأهداف / المفاهيم' : 'Objectives / Concepts'}</p>
                  <p className="font-bold font-mono-num text-[#0B1F3A] dark:text-slate-100 mt-0.5">
                    {(analysis.extractedObjectives?.length || analysis.suggestedObjectives?.length || 0)} / {(analysis.concepts?.length || 0)}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500 dark:text-slate-400">{isRtl ? 'الأمثلة / الأسئلة' : 'Examples / Questions'}</p>
                  <p className="font-bold font-mono-num text-[#A58032] mt-0.5">
                    {(analysis.examples?.length || 0)} / {(analysis.sourceQuestions?.length || 0)}
                    {tokensReport > 0 ? ` · ${tokensReport} tok` : ''}
                  </p>
                </div>
              </div>

              {showJsonInspector && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-[#0B1F3A] text-slate-100 overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-white/10 flex items-center justify-between text-xs">
                    <span className="font-mono text-[#D8BA75]">SourceAnalysis JSON Schema Output</span>
                    <button
                      type="button"
                      onClick={handleCopyJson}
                      className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-white/10 hover:bg-white/20 text-white"
                    >
                      {copiedJson ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedJson ? (isRtl ? 'تم النسخ' : 'Copied') : isRtl ? 'نسخ JSON' : 'Copy JSON'}</span>
                    </button>
                  </div>
                  <pre dir="ltr" className="p-4 text-[11px] leading-relaxed font-mono overflow-x-auto max-h-96">
                    {JSON.stringify(analysis, null, 2)}
                  </pre>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">{isRtl ? 'عنوان الدرس' : 'Title'}</label>
                  <input
                    type="text"
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">{isRtl ? 'المادة الدراسية' : 'Subject'}</label>
                  <input
                    type="text"
                    value={form.subject}
                    onChange={(e) => setForm({ ...form, subject: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">{isRtl ? 'الصف والمرحلة' : 'Grade & Stage'}</label>
                  <input
                    type="text"
                    value={form.grade}
                    onChange={(e) => setForm({ ...form, grade: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-sm"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                <p className="text-xs font-semibold text-[#A58032] mb-1">{isRtl ? 'ملخص التحليل' : 'Analysis Summary'}</p>
                <p>{analysis.summary}</p>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-300 shrink-0 mt-0.5" />
                <span>
                  <strong>{isRtl ? 'تقرير جودة القراءة والـ OCR والصفحات غير المقروءة: ' : 'OCR & Unreadable Pages Report: '}</strong>
                  {analysis.unreadablePagesReport}
                </span>
              </div>
            </section>

            {/* Extracted Page-Linked Objectives */}
            {((analysis.extractedObjectives && analysis.extractedObjectives.length > 0) ||
              (analysis.suggestedObjectives && analysis.suggestedObjectives.length > 0)) && (
              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
                <div className="flex items-center gap-2 mb-4">
                  <Target className="w-4 h-4 text-[#A58032]" />
                  <h3 className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100">
                    {isRtl ? 'الأهداف التعليمية المستخرجة والمرتبطة بالصفحات' : 'Extracted Page-Linked Learning Objectives'}
                  </h3>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {analysis.extractedObjectives && analysis.extractedObjectives.length > 0
                    ? analysis.extractedObjectives.map((obj, idx) => (
                        <div key={idx} className="py-2.5 flex flex-wrap items-baseline justify-between gap-2 text-xs">
                          <p className="text-slate-800 dark:text-slate-200 font-medium leading-relaxed flex-1">{obj.text}</p>
                          <span className="font-mono-num text-[#A58032] font-semibold shrink-0">
                            {obj.pageRef} ·{' '}
                            {obj.domain === 'cognitive'
                              ? isRtl ? 'معرفي' : 'Cognitive'
                              : obj.domain === 'skill'
                              ? isRtl ? 'مهاري' : 'Skill'
                              : isRtl ? 'وجداني' : 'Affective'}{' '}
                            · {obj.origin === 'source' ? (isRtl ? 'من المصدر' : 'Source') : isRtl ? 'مقترح تربوي' : 'Suggested'}
                          </span>
                        </div>
                      ))
                    : analysis.suggestedObjectives.map((text, idx) => (
                        <div key={idx} className="py-2.5 text-xs text-slate-800 dark:text-slate-200 font-medium">
                          {text}
                        </div>
                      ))}
                </div>
              </section>
            )}

            {/* Extracted Main Ideas & Concepts */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
                <h3 className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100 mb-4">
                  {isRtl ? 'الأفكار الرئيسة المستخرجة' : 'Extracted Main Ideas'}
                </h3>
                <div className="space-y-4 divide-y divide-slate-100 dark:divide-slate-800">
                  {(analysis.mainIdeas || []).map((idea, idx) => (
                    <div key={idx} className={idx > 0 ? 'pt-3' : ''}>
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100">{idea.title}</p>
                        <span className="text-xs text-[#A58032] font-mono-num shrink-0">{idea.pageRef}</span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">{idea.details}</p>
                    </div>
                  ))}
                </div>
              </section>

              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
                <h3 className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100 mb-4">
                  {isRtl ? 'المفاهيم والمصطلحات الموثّقة' : 'Verified Concepts & Terms'}
                </h3>
                <div className="space-y-3 divide-y divide-slate-100 dark:divide-slate-800">
                  {(analysis.concepts || []).map((c, idx) => (
                    <div key={idx} className={idx > 0 ? 'pt-3' : ''}>
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100">{c.term}</p>
                        <span className="text-xs text-slate-500 dark:text-slate-400 font-mono-num shrink-0">
                          {c.pageRef} · {c.origin === 'source' ? (isRtl ? 'من المصدر' : 'Source') : isRtl ? 'مقترح' : 'Suggested'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">{c.definition}</p>
                    </div>
                  ))}
                </div>
              </section>
            </div>

            {/* Extracted Examples & Source Questions */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
                <div className="flex items-center gap-2 mb-4">
                  <BookOpen className="w-4 h-4 text-[#A58032]" />
                  <h3 className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100">
                    {isRtl ? 'الأمثلة والتطبيقات المستخرجة من المصدر' : 'Extracted Source Examples'}
                  </h3>
                </div>
                {(analysis.examples || []).length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {isRtl ? 'لم ترد أمثلة صريحة في الصفحات المرفوعة.' : 'No explicit examples detected in the uploaded pages.'}
                  </p>
                ) : (
                  <div className="space-y-3 divide-y divide-slate-100 dark:divide-slate-800">
                    {analysis.examples.map((ex, idx) => (
                      <div key={idx} className={idx > 0 ? 'pt-3' : ''}>
                        <div className="flex items-baseline justify-between gap-2">
                          <p className="text-xs font-semibold text-[#0B1F3A] dark:text-slate-100 leading-relaxed">{ex.text}</p>
                          <span className="text-xs text-[#A58032] font-mono-num shrink-0">{ex.pageRef}</span>
                        </div>
                        {ex.context && <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">{ex.context}</p>}
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
                <div className="flex items-center gap-2 mb-4">
                  <HelpCircle className="w-4 h-4 text-[#A58032]" />
                  <h3 className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100">
                    {isRtl ? 'أسئلة وتمارين الكتاب المستخرجة' : 'Extracted Textbook Questions'}
                  </h3>
                </div>
                {(analysis.sourceQuestions || []).length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {isRtl ? 'لم ترد أسئلة تدريبية في الصفحات المرفوعة.' : 'No textbook questions found in the uploaded pages.'}
                  </p>
                ) : (
                  <div className="space-y-3 divide-y divide-slate-100 dark:divide-slate-800">
                    {analysis.sourceQuestions.map((sq, idx) => (
                      <div key={idx} className={idx > 0 ? 'pt-3' : ''}>
                        <div className="flex items-baseline justify-between gap-2">
                          <p className="text-xs font-semibold text-[#0B1F3A] dark:text-slate-100 leading-relaxed">{sq.question}</p>
                          <span className="text-xs text-[#A58032] font-mono-num shrink-0">{sq.pageRef}</span>
                        </div>
                        {sq.questionType && <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">{sq.questionType}</p>}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>

            {/* Page-by-Page Reference Index */}
            {analysis.pageReferences && analysis.pageReferences.length > 0 && (
              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
                  <h3 className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100">
                    {isRtl ? 'فهرس المراجع المرتبطة بأرقام الصفحات' : 'Page-by-Page Reference Index'}
                  </h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-start">
                    <thead className="bg-[#F7F9FC] dark:bg-slate-950 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="px-4 py-2.5 text-start font-semibold">{isRtl ? 'الصفحة' : 'Page'}</th>
                        <th className="px-4 py-2.5 text-start font-semibold">{isRtl ? 'عنوان القسم' : 'Section'}</th>
                        <th className="px-4 py-2.5 text-start font-semibold">{isRtl ? 'نوع المحتوى' : 'Content Type'}</th>
                        <th className="px-4 py-2.5 text-start font-semibold">{isRtl ? 'الموضوعات الرئيسة' : 'Key Topics'}</th>
                        <th className="px-4 py-2.5 text-start font-semibold">{isRtl ? 'جودة القراءة' : 'Readability'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {analysis.pageReferences.map((ref, idx) => (
                        <tr key={idx}>
                          <td className="px-4 py-2.5 font-mono-num font-bold text-[#A58032] whitespace-nowrap">
                            {ref.pageLabel || (isRtl ? `ص ${ref.pageNumber}` : `p. ${ref.pageNumber}`)}
                          </td>
                          <td className="px-4 py-2.5 font-semibold text-[#0B1F3A] dark:text-slate-100">{ref.sectionTitle}</td>
                          <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            {ref.contentType === 'scanned_image'
                              ? isRtl ? 'صورة (OCR)' : 'Scanned OCR'
                              : ref.contentType === 'table'
                              ? isRtl ? 'جدول' : 'Table'
                              : ref.contentType === 'diagram'
                              ? isRtl ? 'رسم / مخطط' : 'Diagram'
                              : ref.contentType === 'mixed'
                              ? isRtl ? 'مختلط' : 'Mixed'
                              : isRtl ? 'نص' : 'Text'}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">{(ref.keyTopics || []).join(' · ')}</td>
                          <td className="px-4 py-2.5 whitespace-nowrap">
                            <span
                              className={
                                ref.readability === 'clear'
                                  ? 'text-emerald-700 dark:text-emerald-300 font-semibold'
                                  : ref.readability === 'partial'
                                  ? 'text-amber-700 dark:text-amber-300 font-semibold'
                                  : 'text-red-700 dark:text-rose-300 font-semibold'
                              }
                            >
                              {ref.readability === 'clear'
                                ? isRtl ? 'واضحة' : 'Clear'
                                : ref.readability === 'partial'
                                ? isRtl ? 'جزئية' : 'Partial'
                                : isRtl ? 'غير مقروءة' : 'Unreadable'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {analysis.quotes?.length > 0 && (
              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
                <h3 className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100 mb-3">
                  {isRtl ? 'الشواهد والنصوص المقتبسة من المصدر' : 'Extracted Quotes & Citations'}
                </h3>
                <div className="space-y-2.5">
                  {analysis.quotes.map((q, idx) => (
                    <div key={idx} className="p-3 rounded-lg bg-[#F7F9FC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300">
                      <p className="font-medium leading-relaxed">«{q.text}»</p>
                      <p className="text-slate-500 dark:text-slate-400 mt-1">
                        {q.pageRef}
                        {q.requiresTeacherReview
                          ? isRtl
                            ? ' · يحتاج مراجعة وتدقيق المعلم'
                            : ' · Requires teacher verification'
                          : ''}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Confirm or Switch Presentation Template Before Generating Package */}
            <PresentationTemplatePicker
              selectedTemplateId={selectedDesignConfig.templateId}
              onSelectTemplate={(preset) => setSelectedDesignConfig(preset.config)}
              isRtl={isRtl}
              mode="wizard"
              autoVaryEnabled={autoVaryTemplate}
              onToggleAutoVary={handleToggleAutoVaryTemplate}
            />

            {error && (
              <div className="p-4 rounded-xl bg-red-50 dark:bg-rose-950/35 border border-red-200 dark:border-rose-800/70 text-xs sm:text-sm text-red-800 dark:text-rose-200 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 flex-1 min-w-0">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                  <span>{error}</span>
                </div>
                {loadingStage === 'idle' && (
                  <button
                    type="button"
                    onClick={() => void handleGenerateFullPackage()}
                    className="px-3.5 py-1.5 rounded-lg bg-red-700 text-white text-xs font-bold hover:bg-red-800 transition-colors shrink-0"
                  >
                    {isRtl ? 'إعادة المحاولة الآن' : 'Retry Now'}
                  </button>
                )}
              </div>
            )}

            <LessonOutputsSelector
              value={requestedOutputs}
              onChange={setRequestedOutputs}
              lang={lang}
              disabled={loadingStage !== 'idle'}
            />

            <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
              <button
                type="button"
                disabled={loadingStage !== 'idle'}
                onClick={() => setStep('input')}
                className="flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {isRtl ? <ArrowRight className="w-4 h-4" /> : <ArrowLeft className="w-4 h-4" />}
                <span>{isRtl ? 'تعديل المدخلات' : 'Edit Inputs'}</span>
              </button>

              <div className="flex items-center gap-2">
                {loadingStage === 'generating' && (
                  <button
                    type="button"
                    onClick={handleCancelActiveRequest}
                    className="px-4 py-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                  >
                    {isRtl ? 'إلغاء' : 'Cancel'}
                  </button>
                )}
                <button
                  type="button"
                  disabled={loadingStage !== 'idle'}
                  onClick={handleGenerateFullPackage}
                  className="flex items-center gap-2.5 px-7 py-3 bg-[#0B1F3A] text-white text-sm font-bold rounded-lg hover:bg-[#132C4E] transition-colors disabled:opacity-60"
                >
                  {loadingStage === 'generating' ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-[#D8BA75]" />
                      <span>
                        {liveProgressMsg
                          ? `${liveProgressMsg} (${elapsedSec} ${isRtl ? 'ث' : 's'})`
                          : isRtl
                          ? `جارٍ بناء العناصر المختارة... (${elapsedSec} ث)`
                          : `Generating selected deliverables... (${elapsedSec}s)`}
                      </span>
                    </>
                  ) : loadingStage === 'saving' ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-[#D8BA75]" />
                      <span>{isRtl ? `جارٍ حفظ المشروع وفتحه... (${elapsedSec} ث)` : `Saving & opening project... (${elapsedSec}s)`}</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4 text-[#D8BA75]" />
                      <span>
                        {isRtl
                          ? `توليد وحفظ: ${formatRequestedOutputsSummary(requestedOutputs, lang)}`
                          : `Generate & Save: ${formatRequestedOutputsSummary(requestedOutputs, lang)}`}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )
      )}

      {/* Pre-processing PDF Quality Alert Modal */}
      {lowQualityModalAction && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-lg w-full shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-red-50 dark:bg-rose-950/35 border-b border-red-200 dark:border-rose-800/70 flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-red-100 dark:bg-rose-950/50 text-red-700 dark:text-rose-300 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-red-900 dark:text-rose-200">
                    {isRtl
                      ? 'تنبيه قبل المعالجة: جودة الصور داخل ملف PDF منخفضة'
                      : 'Pre-Processing Alert: Low-Quality Images Inside PDF'}
                  </h3>
                  <p className="text-xs text-red-700 dark:text-rose-300 mt-0.5">
                    {isRtl
                      ? 'رصد فحص الجودة المسبق صورًا منخفضة الدقة أو غير واضحة قد تؤثر على دقة قراءة النص العربي.'
                      : 'Pre-upload inspection detected low-resolution or blurry images that may reduce OCR accuracy.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLowQualityModalAction(null)}
                className="p-1.5 rounded-lg text-red-500 hover:bg-red-100"
                aria-label={isRtl ? 'إغلاق' : 'Close'}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[65vh] overflow-y-auto text-xs">
              {files
                .map((f) => ({ file: f, report: pdfQualityMap[getFileFingerprint(f)] }))
                .filter(
                  (item): item is { file: File; report: PdfQualityReport } =>
                    item.report?.qualityLevel === 'low'
                )
                .map(({ file, report }) => (
                  <div
                    key={getFileFingerprint(file)}
                    className="rounded-xl border border-red-200/80 bg-red-50/40 p-3.5 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-extrabold text-[#0B1F3A] dark:text-slate-100 truncate max-w-[260px]">
                        {file.name}
                      </span>
                      <div className="flex items-center gap-1.5 font-mono-num text-[11px]">
                        {report.estimatedMinDpi !== null && (
                          <span className="px-2 py-0.5 rounded bg-red-100 dark:bg-rose-950/50 text-red-800 dark:text-rose-200 font-bold">
                            ≈ {report.estimatedMinDpi} DPI
                          </span>
                        )}
                        {report.minImageWidthPx && report.minImageHeightPx && (
                          <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold">
                            {report.minImageWidthPx}×{report.minImageHeightPx}px
                          </span>
                        )}
                      </div>
                    </div>
                    <ul className="space-y-1 text-red-800 dark:text-rose-200 leading-relaxed">
                      {(isRtl ? report.issuesAr : report.issuesEn).map((issue, idx) => (
                        <li key={idx}>• {issue}</li>
                      ))}
                    </ul>
                  </div>
                ))}

              <div className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-[#FFFDF8] p-3.5 space-y-1.5">
                <p className="font-bold text-[#0B1F3A] dark:text-slate-100">
                  {isRtl ? 'نصائح لتحسين دقة استخراج الدرس:' : 'Tips for Better Lesson Extraction:'}
                </p>
                <ul className="space-y-1 text-slate-600 dark:text-slate-300 leading-relaxed">
                  <li>
                    •{' '}
                    {isRtl
                      ? 'استبدل الملف بصورة مباشرة واضحة لصفحة الكتاب باستخدام «تصوير صفحة الكتاب» في إضاءة جيدة.'
                      : 'Replace with a crisp direct photo using "Take Book Photo" in good lighting.'}
                  </li>
                  <li>
                    •{' '}
                    {isRtl
                      ? 'أو ارفع نسخة PDF أصلية غير مضغوطة بدقة لا تقل عن 150 DPI.'
                      : 'Or upload an uncompressed PDF at 150+ DPI.'}
                  </li>
                  <li>
                    •{' '}
                    {isRtl
                      ? 'إذا رغبت بالمتابعة الآن، يمكنك مراجعة وتعديل أي نص مستخرج قبل توليد الحزمة.'
                      : 'If you proceed now, you can still review and edit extracted text before generating.'}
                  </li>
                </ul>
              </div>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setLowQualityModalAction(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
              >
                {isRtl ? 'العودة لاستبدال الملف' : 'Go Back & Replace File'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const action = lowQualityModalAction;
                  acknowledgedLowQualityRef.current = currentFilesSig;
                  setLowQualityModalAction(null);
                  const fakeEvent = { preventDefault: () => {} } as React.FormEvent;
                  if (action === 'quick') {
                    void handleQuickGenerate(fakeEvent);
                  } else {
                    void handleAnalyze(fakeEvent);
                  }
                }}
                className="px-4 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-bold hover:bg-[#132C4E] transition-colors"
              >
                {isRtl ? 'المتابعة بالمعالجة رغم ذلك' : 'Proceed Anyway'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
