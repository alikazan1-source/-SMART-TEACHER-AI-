/**
 * Lightweight, zero-vulnerability OOXML (.xlsx) workbook generator powered by dynamic JSZip.
 * Produces genuine Microsoft Excel / Google Sheets / Apple Numbers workbooks with:
 * - Multiple worksheets & RTL Arabic sheet view support
 * - Styled navy header row & wrapped text cells
 * - Custom column widths & formula-injection cell sanitization
 * - Zero dependency on legacy SheetJS (xlsx), cutting ~410 KB from the client bundle.
 */

export interface SafeXlsxSheet {
  name: string;
  rows: (string | number | boolean | null | undefined)[][];
  colWidths?: number[];
  rtl?: boolean;
  headerRowIndex?: number;
}

const EXCEL_NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PKG_REL_NS = 'http://schemas.openxmlformats.org/package/2006/relationships';

/** Strips invalid XML 1.0 control chars and escapes XML entities. */
function escapeXml(raw: string): string {
  return raw
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** Prevents spreadsheet formula injection (CSV/XLSX DDE) on untrusted string cells. */
function sanitizeStringCell(raw: string): string {
  const s = raw.replace(/\r\n/g, '\n');
  if (/^[=+\-@\t\r]/.test(s)) {
    return `'${s}`;
  }
  return s;
}

/** Converts 0-based column index to Excel letters (0 -> A, 25 -> Z, 26 -> AA). */
function colIndexToLetter(index: number): string {
  let n = index + 1;
  let letters = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

/** Sanitizes worksheet name per Excel spec (max 31 chars, no []:*?/\, unique). */
function sanitizeSheetName(raw: string, used: Set<string>, fallbackIndex: number): string {
  let cleaned = (raw || `Sheet${fallbackIndex}`)
    .replace(/[\\/*?:[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^'+|'+$/g, '')
    .slice(0, 31);
  if (!cleaned) cleaned = `Sheet${fallbackIndex}`;
  let candidate = cleaned;
  let suffix = 2;
  while (used.has(candidate.toLowerCase())) {
    const tag = ` (${suffix++})`;
    candidate = `${cleaned.slice(0, 31 - tag.length)}${tag}`;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

function buildStylesXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="${EXCEL_NS}">
  <fonts count="2">
    <font>
      <sz val="11"/>
      <color rgb="FF1E293B"/>
      <name val="Calibri"/>
    </font>
    <font>
      <b/>
      <sz val="11"/>
      <color rgb="FFFFFFFF"/>
      <name val="Calibri"/>
    </font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill>
      <patternFill patternType="solid">
        <fgColor rgb="FF0B1F3A"/>
        <bgColor indexed="64"/>
      </patternFill>
    </fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFE2E8F0"/></left>
      <right style="thin"><color rgb="FFE2E8F0"/></right>
      <top style="thin"><color rgb="FFE2E8F0"/></top>
      <bottom style="thin"><color rgb="FFE2E8F0"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="3">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1">
      <alignment vertical="center" wrapText="1"/>
    </xf>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center" wrapText="1"/>
    </xf>
  </cellXfs>
  <cellStyles count="1">
    <cellStyle name="Normal" xfId="0" builtinId="0"/>
  </cellStyles>
</styleSheet>`;
}

function buildWorksheetXml(sheet: SafeXlsxSheet): string {
  const rtlAttr = sheet.rtl ? ' rightToLeft="1"' : '';
  const headerIdx = typeof sheet.headerRowIndex === 'number' ? sheet.headerRowIndex : 0;

  let colsXml = '';
  if (sheet.colWidths && sheet.colWidths.length > 0) {
    const colTags = sheet.colWidths
      .map((w, idx) => {
        const clamped = Math.min(90, Math.max(5, Number(w) || 14));
        return `<col min="${idx + 1}" max="${idx + 1}" width="${clamped}" customWidth="1"/>`;
      })
      .join('');
    colsXml = `<cols>${colTags}</cols>`;
  }

  const rowChunks: string[] = [];
  sheet.rows.forEach((row, rIdx) => {
    const excelRow = rIdx + 1;
    const isHeader = rIdx === headerIdx && row.length > 0;
    const styleId = isHeader ? 2 : 1;
    const rowHeightAttr = isHeader ? ' ht="24" customHeight="1"' : '';

    const cells: string[] = [];
    row.forEach((cellVal, cIdx) => {
      if (cellVal === null || cellVal === undefined || cellVal === '') {
        return;
      }
      const ref = `${colIndexToLetter(cIdx)}${excelRow}`;
      if (typeof cellVal === 'number' && Number.isFinite(cellVal)) {
        cells.push(`<c r="${ref}" s="${styleId}"><v>${cellVal}</v></c>`);
      } else if (typeof cellVal === 'boolean') {
        cells.push(`<c r="${ref}" t="b" s="${styleId}"><v>${cellVal ? 1 : 0}</v></c>`);
      } else {
        const safeText = escapeXml(sanitizeStringCell(String(cellVal)));
        cells.push(
          `<c r="${ref}" t="inlineStr" s="${styleId}"><is><t xml:space="preserve">${safeText}</t></is></c>`
        );
      }
    });

    if (cells.length > 0) {
      rowChunks.push(`<row r="${excelRow}"${rowHeightAttr}>${cells.join('')}</row>`);
    }
  });

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="${EXCEL_NS}">
  <sheetViews>
    <sheetView workbookViewId="0"${rtlAttr}/>
  </sheetViews>
  <sheetFormatPr defaultRowHeight="20"/>
  ${colsXml}
  <sheetData>${rowChunks.join('')}</sheetData>
</worksheet>`;
}

export async function buildSafeXlsxUint8Array(sheets: SafeXlsxSheet[]): Promise<Uint8Array> {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();

  const normalizedSheets = sheets.length > 0 ? sheets : [{ name: 'Sheet1', rows: [] }];
  const usedNames = new Set<string>();
  const resolvedNames = normalizedSheets.map((s, idx) =>
    sanitizeSheetName(s.name, usedNames, idx + 1)
  );

  // 1. [Content_Types].xml
  const sheetOverrides = normalizedSheets
    .map(
      (_, idx) =>
        `<Override PartName="/xl/worksheets/sheet${idx + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    )
    .join('');

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  ${sheetOverrides}
</Types>`
  );

  // 2. _rels/.rels
  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="${PKG_REL_NS}">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
  );

  // 3. xl/workbook.xml
  const sheetsXml = resolvedNames
    .map(
      (name, idx) =>
        `<sheet name="${escapeXml(name)}" sheetId="${idx + 1}" r:id="rId${idx + 1}"/>`
    )
    .join('');

  zip.file(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="${EXCEL_NS}" xmlns:r="${REL_NS}">
  <sheets>${sheetsXml}</sheets>
</workbook>`
  );

  // 4. xl/_rels/workbook.xml.rels
  const sheetRels = normalizedSheets
    .map(
      (_, idx) =>
        `<Relationship Id="rId${idx + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${idx + 1}.xml"/>`
    )
    .join('');
  const styleRelId = normalizedSheets.length + 1;

  zip.file(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="${PKG_REL_NS}">
  ${sheetRels}
  <Relationship Id="rId${styleRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`
  );

  // 5. xl/styles.xml
  zip.file('xl/styles.xml', buildStylesXml());

  // 6. xl/worksheets/sheetN.xml
  normalizedSheets.forEach((sheet, idx) => {
    zip.file(`xl/worksheets/sheet${idx + 1}.xml`, buildWorksheetXml(sheet));
  });

  return zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}

export async function downloadSafeXlsx(sheets: SafeXlsxSheet[], filename: string): Promise<void> {
  const bytes = await buildSafeXlsxUint8Array(sheets);
  const blob = new Blob([new Uint8Array(bytes)], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1200);
}
