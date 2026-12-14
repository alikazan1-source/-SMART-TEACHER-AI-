import JSZip from 'jszip';
import type { PptxTransitionStyle } from '../src/types/lesson';

/**
 * Post-processes a generated `.pptx` OOXML ZIP buffer to inject native PowerPoint
 * slide transitions (`<p:transition>`) into every slide XML cleanly and safely.
 *
 * Uses standard PresentationML 2007/2013 elements compatible with PowerPoint,
 * LibreOffice Impress, Google Slides, and Keynote.
 */
export function buildSlideTransitionXml(style: PptxTransitionStyle): string {
  if (style === 'none') return '';
  if (style === 'push_rtl') {
    return '<p:transition spd="med" advClick="1"><p:push dir="r"/></p:transition>';
  }
  if (style === 'wipe_rtl') {
    return '<p:transition spd="med" advClick="1"><p:wipe dir="r"/></p:transition>';
  }
  // Default: calm, disciplined classroom fade
  return '<p:transition spd="med" advClick="1"><p:fade/></p:transition>';
}

export async function injectPptxTransitions(
  pptxBuffer: Buffer,
  style: PptxTransitionStyle = 'fade'
): Promise<Buffer> {
  const transitionXml = buildSlideTransitionXml(style);
  if (!transitionXml) return pptxBuffer;

  const zip = await JSZip.loadAsync(pptxBuffer);
  const slidePaths = Object.keys(zip.files).filter((name) =>
    /^ppt\/slides\/slide\d+\.xml$/i.test(name)
  );

  for (const slidePath of slidePaths) {
    const file = zip.file(slidePath);
    if (!file) continue;
    const xml = await file.async('string');
    if (xml.includes('<p:transition')) continue;

    // Insert <p:transition> cleanly right before </p:sld> (or before <p:timing> if present)
    let updated = xml;
    if (xml.includes('<p:timing>')) {
      updated = xml.replace('<p:timing>', `${transitionXml}<p:timing>`);
    } else if (xml.includes('</p:sld>')) {
      updated = xml.replace('</p:sld>', `${transitionXml}</p:sld>`);
    }
    zip.file(slidePath, updated);
  }

  const outUint8 = await zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
  return Buffer.from(outUint8);
}
