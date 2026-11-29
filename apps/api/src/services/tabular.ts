import { Readable } from 'node:stream';
import { parse as parseCsvSync } from 'csv-parse/sync';
import ExcelJS from 'exceljs';

export const SHEET_MAX_BYTES = 10 * 1024 * 1024;
export const SHEET_MAX_ROWS = 10_000;

export class TabularError extends Error {}

export type TabularKind = 'csv' | 'xlsx';

/**
 * Detects a spreadsheet from its bytes. .xls (old binary Excel) is rejected with a clear message;
 * a zip is only accepted as .xlsx when it contains the workbook part.
 */
export function detectTabular(buf: Buffer, filename: string): TabularKind | 'xls' | null {
  if (buf.subarray(0, 8).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]))) return 'xls';
  if (buf.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04])))
    return buf.includes(Buffer.from('xl/workbook')) || buf.includes(Buffer.from('xl/')) ? 'xlsx' : null;
  if (/\.xls$/i.test(filename)) return 'xls';
  // CSV: text without NUL bytes, valid UTF-8 (a BOM is fine)
  if (buf.includes(0)) return null;
  const text = buf.toString('utf8');
  if (text.includes('�')) return null;
  return /\.(csv|tsv|txt)$/i.test(filename) || /[,;\t]/.test(text.slice(0, 2000)) ? 'csv' : null;
}

/** Picks the delimiter that splits the first lines most consistently (`,` `;` or tab). */
export function detectDelimiter(text: string): ',' | ';' | '\t' {
  const lines = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((l) => l.trim())
    .slice(0, 10);
  let best: ',' | ';' | '\t' = ',';
  let bestScore = -1;
  for (const d of [',', ';', '\t'] as const) {
    const counts = lines.map((l) => l.split(d).length - 1);
    if (!counts.length || counts[0] === 0) continue;
    const same = counts.filter((c) => c === counts[0]).length;
    const score = same * 100 + counts[0]!;
    if (score > bestScore) {
      bestScore = score;
      best = d;
    }
  }
  return best;
}

const cap = (rows: string[][]) =>
  rows.slice(0, SHEET_MAX_ROWS + 1).map((r) => r.slice(0, 50).map((c) => c.slice(0, 2000)));

export function parseCsvBuffer(buf: Buffer): string[][] {
  const text = buf.toString('utf8');
  try {
    const rows = parseCsvSync(text, {
      bom: true,
      delimiter: detectDelimiter(text),
      relax_column_count: true,
      relax_quotes: true,
      skip_empty_lines: true,
      to_line: SHEET_MAX_ROWS + 50,
    }) as string[][];
    return cap(rows.map((r) => r.map((c) => String(c ?? '').trim())));
  } catch {
    throw new TabularError('Could not read this CSV file. Check that it is a valid CSV.');
  }
}

function cellText(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'object') {
    const o = v as unknown as Record<string, unknown>;
    // formula -> cached result only (formulas are never evaluated)
    if ('result' in o) return cellText(o.result as ExcelJS.CellValue);
    if ('richText' in o) return (o.richText as { text: string }[]).map((t) => t.text).join('');
    if ('text' in o) return String(o.text);
    if ('error' in o) return '';
    return '';
  }
  return String(v);
}

/**
 * Streams an .xlsx (values only; formulas, macros, images and styles are ignored).
 * Returns the sheet names and the rows of the chosen sheet (default: the first).
 */
export async function parseXlsxBuffer(
  buf: Buffer,
  sheet?: string | null,
): Promise<{ sheets: string[]; rows: string[][] }> {
  let result: { sheets: string[]; rows: string[][]; picked: boolean };
  try {
    result = await streamXlsx(buf, sheet);
  } catch {
    // exceljs's streaming reader fails when the zip lists sheets before xl/workbook.xml;
    // fall back to the in-memory loader (files are capped at 10 MB)
    try {
      result = await loadXlsx(buf, sheet);
    } catch {
      throw new TabularError('Could not read this Excel file. Save it as .xlsx or .csv and try again.');
    }
  }
  if (sheet && !result.picked) throw new TabularError(`Sheet "${sheet}" was not found in this file.`);
  return { sheets: result.sheets, rows: cap(result.rows) };
}

const rowCells = (values: unknown) =>
  (Array.isArray(values) ? (values as ExcelJS.CellValue[]).slice(1) : []).map((c) => cellText(c).trim());

async function streamXlsx(buf: Buffer, sheet?: string | null) {
  const sheets: string[] = [];
  let rows: string[][] = [];
  let picked = false;
  const reader = new ExcelJS.stream.xlsx.WorkbookReader(Readable.from(buf), {
    worksheets: 'emit',
    sharedStrings: 'cache',
    hyperlinks: 'ignore',
    styles: 'ignore',
  });
  for await (const ws of reader) {
    const name = (ws as unknown as { name?: string }).name ?? `Sheet${sheets.length + 1}`;
    sheets.push(name);
    const want = !picked && (sheet ? name === sheet : true);
    const out: string[][] = [];
    for await (const row of ws) {
      if (!want || out.length > SHEET_MAX_ROWS + 50) continue;
      const cells = rowCells((row as ExcelJS.Row).values);
      if (cells.some(Boolean)) out.push(cells);
    }
    if (want) {
      picked = true;
      rows = out;
    }
  }
  return { sheets, rows, picked };
}

async function loadXlsx(buf: Buffer, sheet?: string | null) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as unknown as ArrayBuffer);
  const sheets = wb.worksheets.map((w) => w.name);
  const ws = sheet ? wb.getWorksheet(sheet) : wb.worksheets[0];
  const rows: string[][] = [];
  ws?.eachRow((row) => {
    if (rows.length > SHEET_MAX_ROWS + 50) return;
    const cells = rowCells(row.values);
    if (cells.some(Boolean)) rows.push(cells);
  });
  return { sheets, rows, picked: !!ws };
}

export async function parseTabular(buf: Buffer, kind: TabularKind, sheet?: string | null) {
  if (kind === 'csv') return { sheets: [] as string[], rows: parseCsvBuffer(buf) };
  return parseXlsxBuffer(buf, sheet);
}

/** Information from a sheet: every row becomes "Header: value" lines, rows separated by blank lines. */
export function rowsToText(rows: string[][], headerRow = 1): { text: string; rowCount: number } {
  const headers = (rows[headerRow - 1] ?? []).map((h, i) => h.trim() || `Column ${i + 1}`);
  const body = rows.slice(headerRow, headerRow + SHEET_MAX_ROWS);
  const blocks = body
    .map((r) =>
      headers
        .map((h, i) => (r[i]?.trim() ? `${h}: ${r[i]!.trim()}` : ''))
        .filter(Boolean)
        .join('\n'),
    )
    .filter(Boolean);
  return { text: blocks.join('\n\n'), rowCount: blocks.length };
}
