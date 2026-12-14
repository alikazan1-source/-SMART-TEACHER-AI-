import type { PDFDict as PdfDictType } from 'pdf-lib';

export interface PdfQualityReport {
  totalPages: number;
  inspectedPages: number;
  qualityLevel: 'high' | 'medium' | 'low';
  isScannedOnly: boolean;
  embeddedImageCount: number;
  lowResImageCount: number;
  minImageWidthPx: number | null;
  minImageHeightPx: number | null;
  estimatedMinDpi: number | null;
  blurryImageCount: number;
  lowContrastCount: number;
  issuesAr: string[];
  issuesEn: string[];
  recommendationsAr: string[];
  recommendationsEn: string[];
}

interface ImageSharpnessMetrics {
  laplacianVariance: number;
  contrastStdDev: number;
  meanLuminance: number;
}

/**
 * Decodes an embedded JPEG byte stream on an offscreen canvas and computes
 * Laplacian variance (edge sharpness) plus luminance contrast to detect blurry
 * or washed-out phone scans inside PDF files.
 */
async function analyzeJpegSharpness(bytes: Uint8Array): Promise<ImageSharpnessMetrics | null> {
  if (typeof document === 'undefined' || typeof Blob === 'undefined') return null;
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: 'image/jpeg' });
  const objectUrl = URL.createObjectURL(blob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      const timer = window.setTimeout(() => reject(new Error('decode_timeout')), 2500);
      el.onload = () => {
        window.clearTimeout(timer);
        resolve(el);
      };
      el.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error('decode_failed'));
      };
      el.src = objectUrl;
    });

    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    if (natW < 32 || natH < 32) return null;

    // Sample at a consistent inspection scale (max 420px) for fast, uniform blur detection
    const maxSampleDim = 420;
    const scale = Math.min(1, maxSampleDim / Math.max(natW, natH));
    const w = Math.max(32, Math.round(natW * scale));
    const h = Math.max(32, Math.round(natH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;

    ctx.drawImage(img, 0, 0, w, h);
    const { data } = ctx.getImageData(0, 0, w, h);
    const totalPixels = w * h;
    const gray = new Float32Array(totalPixels);

    let lumSum = 0;
    for (let i = 0; i < totalPixels; i++) {
      const p = i * 4;
      const y = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
      gray[i] = y;
      lumSum += y;
    }
    const meanLuminance = lumSum / totalPixels;

    let lumSqDiff = 0;
    for (let i = 0; i < totalPixels; i++) {
      const d = gray[i] - meanLuminance;
      lumSqDiff += d * d;
    }
    const contrastStdDev = Math.sqrt(lumSqDiff / totalPixels);

    // 4-neighbor discrete Laplacian variance on interior pixels
    let lapSum = 0;
    let lapSqSum = 0;
    let lapCount = 0;
    for (let y = 1; y < h - 1; y++) {
      const row = y * w;
      for (let x = 1; x < w - 1; x++) {
        const idx = row + x;
        const lap =
          gray[idx - w] +
          gray[idx + w] +
          gray[idx - 1] +
          gray[idx + 1] -
          4 * gray[idx];
        lapSum += lap;
        lapSqSum += lap * lap;
        lapCount++;
      }
    }

    if (lapCount === 0) return null;
    const lapMean = lapSum / lapCount;
    const laplacianVariance = Math.max(0, lapSqSum / lapCount - lapMean * lapMean);

    return {
      laplacianVariance,
      contrastStdDev,
      meanLuminance,
    };
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Inspects an uploaded PDF locally in the browser using pdf-lib to detect:
 * 1. Total page count & whether pages have digital text fonts vs scanned images only.
 * 2. Embedded image pixel dimensions & effective DPI against page size.
 * 3. Visual sharpness (blur) and contrast of embedded JPEG scans via Canvas Laplacian analysis.
 */
export async function inspectPdfQuality(file: File): Promise<PdfQualityReport | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      (async (): Promise<PdfQualityReport | null> => {
        const { PDFDocument, PDFName, PDFDict, PDFNumber, PDFRawStream, PDFArray } = await import(
          'pdf-lib'
        );
        const bytes = await file.arrayBuffer();
        const doc = await PDFDocument.load(bytes, {
          ignoreEncryption: true,
          updateMetadata: false,
        });

        const pages = doc.getPages();
        const totalPages = pages.length;
        if (!Number.isFinite(totalPages) || totalPages <= 0) return null;

        const maxPagesToInspect = Math.min(totalPages, 12);
        const context = doc.context;

        let pagesWithFonts = 0;
        let embeddedImageCount = 0;
        let lowResImageCount = 0;
        let mediumResImageCount = 0;
        let minImageWidthPx: number | null = null;
        let minImageHeightPx: number | null = null;
        let estimatedMinDpi: number | null = null;
        let blurryImageCount = 0;
        let lowContrastCount = 0;

        const jpegStreamsToInspect: Uint8Array[] = [];
        const seenStreamRefs = new Set<string>();

        const readNumeric = (dict: PdfDictType, key: string): number | null => {
          const val = dict.lookup(PDFName.of(key));
          if (val instanceof PDFNumber) {
            return val.asNumber();
          }
          return null;
        };

        const isJpegFilter = (dict: PdfDictType): boolean => {
          const filter = dict.lookup(PDFName.of('Filter'));
          if (!filter) return false;
          if (filter instanceof PDFName) {
            return filter.decodeText() === 'DCTDecode';
          }
          if (filter instanceof PDFArray) {
            for (let i = 0; i < filter.size(); i++) {
              const item = filter.lookup(i);
              if (item instanceof PDFName && item.decodeText() === 'DCTDecode') {
                return true;
              }
            }
          }
          return false;
        };

        for (let pIdx = 0; pIdx < maxPagesToInspect; pIdx++) {
          const page = pages[pIdx];
          const { width: pageWidthPt, height: pageHeightPt } = page.getSize();
          const pageWidthIn = Math.max(1, pageWidthPt / 72);
          const pageHeightIn = Math.max(1, pageHeightPt / 72);

          const resources = page.node.Resources();
          if (!resources) continue;

          const fontDict = resources.lookupMaybe(PDFName.of('Font'), PDFDict);
          if (fontDict && fontDict.entries().length > 0) {
            pagesWithFonts++;
          }

          const xObjectDict = resources.lookupMaybe(PDFName.of('XObject'), PDFDict);
          if (!xObjectDict) continue;

          for (const [, rawRef] of xObjectDict.entries()) {
            const refTag = typeof rawRef?.toString === 'function' ? rawRef.toString() : '';
            if (refTag && seenStreamRefs.has(refTag)) continue;
            if (refTag) seenStreamRefs.add(refTag);

            const obj = context.lookup(rawRef);
            if (!(obj instanceof PDFRawStream)) continue;

            const dict = obj.dict;
            const subtype = dict.lookup(PDFName.of('Subtype'));
            if (!(subtype instanceof PDFName) || subtype.decodeText() !== 'Image') continue;

            const imgW = readNumeric(dict, 'Width');
            const imgH = readNumeric(dict, 'Height');
            if (!imgW || !imgH) continue;

            // Ignore tiny decorative icons / logos / masks (< 120px on both sides)
            if (imgW < 120 && imgH < 120) continue;

            embeddedImageCount++;
            if (minImageWidthPx === null || imgW < minImageWidthPx) minImageWidthPx = imgW;
            if (minImageHeightPx === null || imgH < minImageHeightPx) minImageHeightPx = imgH;

            // Compute effective DPI assuming page-level or significant content image
            const dpiX = imgW / pageWidthIn;
            const dpiY = imgH / pageHeightIn;
            const effDpi = Math.round(Math.min(dpiX, dpiY));

            if (estimatedMinDpi === null || effDpi < estimatedMinDpi) {
              estimatedMinDpi = effDpi;
            }

            if (effDpi < 115 || imgW < 650 || imgH < 650) {
              lowResImageCount++;
            } else if (effDpi < 150 || imgW < 950) {
              mediumResImageCount++;
            }

            // Queue up to 3 representative JPEG streams for real pixel blur/contrast inspection
            if (
              jpegStreamsToInspect.length < 3 &&
              isJpegFilter(dict) &&
              obj.contents.byteLength > 2048 &&
              obj.contents.byteLength < 6 * 1024 * 1024
            ) {
              jpegStreamsToInspect.push(obj.contents);
            }
          }
        }

        // Run real sharpness & contrast checks on sampled embedded JPEG pages
        for (const jpegBytes of jpegStreamsToInspect) {
          const metrics = await analyzeJpegSharpness(jpegBytes);
          if (!metrics) continue;
          // Sharp textbook scans at 420px sample scale typically have Laplacian variance > 90
          if (metrics.laplacianVariance < 42) {
            blurryImageCount++;
          }
          if (
            metrics.contrastStdDev < 22 ||
            metrics.meanLuminance < 48 ||
            metrics.meanLuminance > 242
          ) {
            lowContrastCount++;
          }
        }

        const isScannedOnly = embeddedImageCount > 0 && pagesWithFonts === 0;
        const avgBytesPerPage = file.size / Math.max(1, totalPages);
        const severelyCompressedScan =
          isScannedOnly && avgBytesPerPage < 42 * 1024 && (estimatedMinDpi === null || estimatedMinDpi < 150);

        const issuesAr: string[] = [];
        const issuesEn: string[] = [];
        const recommendationsAr: string[] = [];
        const recommendationsEn: string[] = [];

        if (lowResImageCount > 0) {
          const resDetails =
            minImageWidthPx && minImageHeightPx && estimatedMinDpi
              ? ` (${minImageWidthPx}×${minImageHeightPx} بكسل · ≈ ${estimatedMinDpi} DPI)`
              : '';
          const resDetailsEn =
            minImageWidthPx && minImageHeightPx && estimatedMinDpi
              ? ` (${minImageWidthPx}×${minImageHeightPx}px · ~${estimatedMinDpi} DPI)`
              : '';
          issuesAr.push(
            `توجد ${lowResImageCount} صورة بدقة منخفضة داخل الملف${resDetails}، ما قد يقلل دقة قراءة النص العربي (OCR).`
          );
          issuesEn.push(
            `Detected ${lowResImageCount} low-resolution embedded image(s)${resDetailsEn}, which may reduce OCR accuracy.`
          );
        }

        if (blurryImageCount > 0) {
          issuesAr.push(
            `تم رصد ضبابية أو عدم وضوح في حواف النص داخل ${blurryImageCount} صفحة مصوّرة من الملف.`
          );
          issuesEn.push(
            `Detected blur or soft text edges in ${blurryImageCount} scanned page(s).`
          );
        }

        if (lowContrastCount > 0) {
          issuesAr.push(
            'التباين أو الإضاءة في بعض صفحات الملف ضعيف (إضاءة معتمة أو انعكاس ضوء)، ما قد يصعّب استخراج النصوص.'
          );
          issuesEn.push(
            'Low contrast or uneven lighting detected in scanned pages, which may hinder text extraction.'
          );
        }

        if (severelyCompressedScan && lowResImageCount === 0) {
          issuesAr.push(
            'الملف يبدو مصوّرًا ومضغوطًا بدرجة عالية جدًا (حجم صغير جدًا للصفحة الواحدة)، وقد تكون النصوص الدقيقة غير مقروءة.'
          );
          issuesEn.push(
            'This scanned PDF appears heavily compressed (very small size per page), which may make fine text hard to read.'
          );
        }

        if (mediumResImageCount > 0 && lowResImageCount === 0 && blurryImageCount === 0) {
          const dpiTag = estimatedMinDpi ? ` (≈ ${estimatedMinDpi} DPI)` : '';
          issuesAr.push(
            `دقة الصور داخل الملف متوسطة${dpiTag}؛ ستتم القراءة الآلية لكن يُنصح بمراجعة النص المستخرج.`
          );
          issuesEn.push(
            `Embedded images have moderate resolution${dpiTag}; OCR will run, but reviewing extracted text is advised.`
          );
        }

        let qualityLevel: 'high' | 'medium' | 'low' = 'high';
        if (
          lowResImageCount > 0 ||
          blurryImageCount > 0 ||
          lowContrastCount > 0 ||
          severelyCompressedScan
        ) {
          // If digital selectable fonts exist on most pages alongside small embedded graphics, treat as medium rather than blocking low
          const mostlyDigitalText =
            pagesWithFonts >= Math.ceil(maxPagesToInspect * 0.7) && !isScannedOnly;
          qualityLevel = mostlyDigitalText && blurryImageCount === 0 ? 'medium' : 'low';
        } else if (mediumResImageCount > 0) {
          qualityLevel = 'medium';
        }

        if (qualityLevel === 'low') {
          recommendationsAr.push(
            'التقط صورة واضحة ومباشرة لصفحة الكتاب بكاميرا الهاتف في إضاءة جيدة بدلاً من ملف PDF منخفض الدقة.',
            'إذا كان لديك نسخة PDF أصلية غير مضغوطة (بدقة 150 DPI فأعلى)، يُفضّل رفعها لضمان دقة الآيات والنصوص.',
            'يمكنك المتابعة رغم ذلك ثم مراجعة وتعديل النص المستخرج في خطوة المراجعة.'
          );
          recommendationsEn.push(
            'Capture a crisp, well-lit textbook photo directly with your phone camera instead of a low-res PDF.',
            'Upload the original uncompressed PDF (150+ DPI) if available for maximum Arabic OCR fidelity.',
            'You can still proceed and review/correct any extracted text in the review step.'
          );
        } else if (qualityLevel === 'medium') {
          recommendationsAr.push(
            'يُنصح بمراجعة النصوص والشواهد المستخرجة بعد التحليل للتأكد من دقتها.'
          );
          recommendationsEn.push(
            'Review extracted quotes and terms after analysis to verify accuracy.'
          );
        }

        return {
          totalPages,
          inspectedPages: maxPagesToInspect,
          qualityLevel,
          isScannedOnly,
          embeddedImageCount,
          lowResImageCount,
          minImageWidthPx,
          minImageHeightPx,
          estimatedMinDpi,
          blurryImageCount,
          lowContrastCount,
          issuesAr,
          issuesEn,
          recommendationsAr,
          recommendationsEn,
        };
      })(),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), 7000);
      }),
    ]);
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
