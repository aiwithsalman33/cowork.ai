import { readFile, unlink } from 'node:fs/promises';
import { Prisma } from '@prisma/client';
import { prisma } from '../db/client.js';
import { logger } from '../lib/logger.js';
import { logEvent } from './audit.js';
import { parseTabular, rowsToText, SHEET_MAX_ROWS, TabularError, type TabularKind } from './tabular.js';
import { ProductSourceError, readSourceRows, replaceProducts } from './products.js';

export const KNOWLEDGE_MAX_BYTES = 10 * 1024 * 1024;
export const MAX_PAGES = 300;
export const MAX_CHARS = 500_000;
const CHUNK_SIZE = 1_200;
const CHUNK_OVERLAP = 150;
const CHUNK_MAX = 2_000;

export type DocKind = 'pdf' | 'docx' | 'txt' | 'md';
export const MIME: Record<DocKind, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  txt: 'text/plain',
  md: 'text/markdown',
};

export class KnowledgeError extends Error {}

/**
 * Detects the file type from its bytes (never trusts the browser's content type).
 * Returns null for unsupported files; 'doc' for legacy Word files (rejected with 422).
 */
export function detectKind(buf: Buffer, filename: string): DocKind | 'doc' | null {
  if (buf.subarray(0, 5).toString('latin1') === '%PDF-') return 'pdf';
  // legacy .doc: OLE compound file
  if (buf.subarray(0, 8).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]))) return 'doc';
  if (buf.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))) {
    // zip: a .docx contains word/document.xml
    return buf.includes(Buffer.from('word/')) ? 'docx' : null;
  }
  // text: valid UTF-8 without NUL bytes
  if (buf.includes(0)) return null;
  const text = buf.toString('utf8');
  if (text.includes('�')) return null;
  return /\.(md|markdown)$/i.test(filename) ? 'md' : 'txt';
}

/** Extracts plain text. Throws KnowledgeError with a message for the owner. */
export async function extractText(buf: Buffer, kind: DocKind): Promise<{ text: string; pages?: number }> {
  if (kind === 'txt' || kind === 'md') return { text: buf.toString('utf8') };
  if (kind === 'docx') {
    const mammoth = await import('mammoth');
    const res = await mammoth.extractRawText({ buffer: buf });
    return { text: res.value };
  }
  const { getDocumentProxy, extractText: pdfText } = await import('unpdf');
  const pdf = await getDocumentProxy(new Uint8Array(buf));
  if (pdf.numPages > MAX_PAGES)
    throw new KnowledgeError(`This PDF has ${pdf.numPages} pages; the limit is ${MAX_PAGES}.`);
  const { text } = await pdfText(pdf, { mergePages: false });
  const pages = text as string[];
  const joined = pages.join('\n\n');
  // a scan has (almost) no text layer
  if (joined.replace(/\s/g, '').length < 10)
    throw new KnowledgeError(
      'No text found in this PDF. It looks scanned (images only). Upload a PDF with selectable text, or a DOCX/TXT file.',
    );
  return { text: joined, pages: pdf.numPages };
}

export interface Chunk {
  ord: number;
  heading: string | null;
  content: string;
}

const isHeading = (line: string) =>
  /^#{1,6}\s+\S/.test(line) ||
  (line.length <= 80 &&
    /^[A-Z0-9][^.!?]*$/.test(line) &&
    /[A-Za-z]/.test(line) &&
    line === line.toUpperCase());

/** Splits text into ~1,200-char chunks with 150 chars of overlap, remembering the last heading. */
export function chunkText(raw: string): Chunk[] {
  const text = raw
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  const paras = text.split(/\n\n+/);
  const chunks: Chunk[] = [];
  let heading: string | null = null;
  let buf = '';
  let bufHeading: string | null = null;
  const flush = () => {
    const content = buf.trim();
    if (content)
      chunks.push({ ord: chunks.length, heading: bufHeading, content: content.slice(0, CHUNK_MAX) });
    buf = content.length > CHUNK_OVERLAP ? content.slice(-CHUNK_OVERLAP) : '';
    bufHeading = heading;
  };
  for (const p of paras) {
    const firstLine = (p.split('\n')[0] ?? '').trim();
    if (isHeading(firstLine)) {
      if (buf.trim().length > CHUNK_OVERLAP) flush();
      heading = firstLine.replace(/^#+\s*/, '').slice(0, 200);
      bufHeading = heading;
    }
    // very long paragraphs are cut into pieces
    let rest = p;
    while (rest.length) {
      const room = CHUNK_SIZE - buf.length;
      if (rest.length <= room) {
        buf += (buf ? '\n\n' : '') + rest;
        rest = '';
      } else {
        let cut = rest.lastIndexOf(' ', Math.max(room, 200));
        if (cut <= 0) cut = Math.max(room, 200);
        buf += (buf ? ' ' : '') + rest.slice(0, cut);
        rest = rest.slice(cut).trimStart();
        flush();
      }
    }
    if (buf.length >= CHUNK_SIZE) flush();
  }
  if (buf.trim().length > (chunks.length ? CHUNK_OVERLAP : 0)) {
    const content = buf.trim();
    chunks.push({ ord: chunks.length, heading: bufHeading, content: content.slice(0, CHUNK_MAX) });
  }
  return chunks;
}

/** Parsing gives up after this long (pg-boss also expires the job at 120 s). */
export const INGEST_TIMEOUT_MS = 120_000;

function withTimeout<T>(p: Promise<T>, ms = INGEST_TIMEOUT_MS): Promise<T> {
  let t: NodeJS.Timeout;
  return Promise.race([
    p.finally(() => clearTimeout(t)),
    new Promise<T>((_, rej) => {
      t = setTimeout(
        () => rej(new KnowledgeError('Reading this file took too long. Try a smaller file.')),
        ms,
      );
    }),
  ]);
}

/** Chunks and stores text for a document, enforcing the per-file and plan character limits. */
async function storeDocumentText(
  doc: { id: string; userId: string; name: string },
  text: string,
  extra: { pages?: number | null; rowCount?: number | null; synced?: boolean } = {},
) {
  if (!text.trim()) throw new KnowledgeError('No text found in this file.');
  if (text.length > MAX_CHARS)
    throw new KnowledgeError(
      `This source has ${text.length.toLocaleString('en-IN')} characters; the limit per source is ${MAX_CHARS.toLocaleString('en-IN')}.`,
    );
  const { knowledgeChars } = (await import('./plans.js')).plan(
    (await prisma.user.findUniqueOrThrow({ where: { id: doc.userId }, select: { plan: true } })).plan,
  ).limits;
  const used = await prisma.knowledgeDocument.aggregate({
    where: { userId: doc.userId, status: 'READY', id: { not: doc.id } },
    _sum: { charCount: true },
  });
  if ((used._sum.charCount ?? 0) + text.length > knowledgeChars)
    throw new KnowledgeError(
      `Your plan allows ${knowledgeChars.toLocaleString('en-IN')} characters of knowledge in total. Delete a source or upgrade.`,
    );
  const chunks = chunkText(text);
  await prisma.$transaction([
    prisma.knowledgeChunk.deleteMany({ where: { documentId: doc.id } }),
    prisma.knowledgeChunk.createMany({
      data: chunks.map((c) => ({ ...c, userId: doc.userId, documentId: doc.id })),
    }),
    prisma.knowledgeDocument.update({
      where: { id: doc.id },
      data: {
        status: 'READY',
        error: null,
        pages: extra.pages ?? null,
        rowCount: extra.rowCount ?? null,
        charCount: text.length,
        chunkCount: chunks.length,
        ...(extra.synced ? { lastSyncedAt: new Date() } : {}),
      },
    }),
  ]);
  await logEvent(doc.userId, 'INFO', 'knowledge.ingested', `Knowledge source "${doc.name}" is ready`, {
    documentId: doc.id,
    chunks: chunks.length,
  });
}

async function failDocument(documentId: string, err: unknown, fallback: string) {
  const known =
    err instanceof KnowledgeError || err instanceof TabularError || err instanceof ProductSourceError;
  if (!known) logger.warn({ err: (err as Error).message, documentId }, 'knowledge ingest failed');
  await prisma.knowledgeDocument.update({
    where: { id: documentId },
    data: { status: 'FAILED', error: known ? (err as Error).message : fallback },
  });
}

export type IngestKind = DocKind | TabularKind;

/**
 * Background job: extract, chunk and store an uploaded file (a document, or a spreadsheet used as
 * information: one "Header: value" block per row). The temp file is always deleted, and the text
 * is never logged.
 */
export async function ingestDocument(documentId: string, tempPath: string, kind: IngestKind) {
  try {
    const doc = await prisma.knowledgeDocument.findUnique({ where: { id: documentId } });
    if (!doc) return;
    try {
      const buf = await readFile(tempPath);
      if (kind === 'csv' || kind === 'xlsx') {
        const { rows } = await withTimeout(parseTabular(buf, kind, doc.sourceRef));
        const { text, rowCount } = rowsToText(rows, doc.headerRow);
        await storeDocumentText(doc, text, { rowCount });
      } else {
        const { text, pages } = await withTimeout(extractText(buf, kind));
        await storeDocumentText(doc, text, { pages });
      }
    } catch (err) {
      await failDocument(documentId, err, 'Could not read this file. Is it a valid document?');
    }
  } finally {
    await unlink(tempPath).catch(() => null);
  }
}

/** Re-reads a linked Google Sheet / public sheet used as information into the same document. */
export async function syncSheetDocument(documentId: string) {
  const doc = await prisma.knowledgeDocument.findUnique({ where: { id: documentId } });
  if (!doc || (doc.sourceKind !== 'GOOGLE_SHEET' && doc.sourceKind !== 'PUBLIC_SHEET') || !doc.sourceRef)
    return;
  try {
    const rows = await withTimeout(
      readSourceRows(
        doc.userId,
        doc.sourceKind === 'PUBLIC_SHEET'
          ? { kind: 'PUBLIC_CSV', csvUrl: doc.sourceRef, spreadsheetId: null, tab: null }
          : { kind: 'GOOGLE_SHEET', spreadsheetId: doc.sourceRef, tab: doc.sourceTab, csvUrl: null },
        SHEET_MAX_ROWS + doc.headerRow,
      ),
    );
    const { text, rowCount } = rowsToText(rows, doc.headerRow);
    await storeDocumentText(doc, text, { rowCount, synced: true });
  } catch (err) {
    await failDocument(
      documentId,
      err,
      'Could not read the sheet. Check that Google is still connected and the sheet exists.',
    );
    await prisma.knowledgeDocument.update({ where: { id: documentId }, data: { lastSyncedAt: new Date() } });
  }
}

/** Linked information sheets not synced for 30 minutes (minute tick, a few at a time). */
export async function dueSheetDocuments(now = new Date(), batch = 5): Promise<string[]> {
  const rows = await prisma.knowledgeDocument.findMany({
    where: {
      sourceKind: { in: ['GOOGLE_SHEET', 'PUBLIC_SHEET'] },
      autoSync: true,
      status: { not: 'PROCESSING' },
      OR: [{ lastSyncedAt: null }, { lastSyncedAt: { lt: new Date(now.getTime() - 30 * 60_000) } }],
    },
    select: { id: true },
    orderBy: { lastSyncedAt: { sort: 'asc', nulls: 'first' } },
    take: batch,
  });
  return rows.map((r) => r.id);
}

/**
 * Products from an uploaded CSV/XLSX (ProductSource kind FILE_UPLOAD): parse, map with the saved
 * column map and replace the source's rows in one transaction. The temp file is always deleted.
 */
export async function ingestProductFile(sourceId: string, tempPath: string, kind: TabularKind) {
  try {
    const src = await prisma.productSource.findUnique({ where: { id: sourceId } });
    if (!src) return;
    try {
      const buf = await readFile(tempPath);
      const { rows } = await withTimeout(parseTabular(buf, kind, src.tab));
      await replaceProducts(src, rows);
    } catch (err) {
      const known = err instanceof TabularError || err instanceof KnowledgeError;
      if (!known) logger.warn({ err: (err as Error).message, sourceId }, 'product file ingest failed');
      await prisma.productSource.update({
        where: { id: sourceId },
        data: { status: 'FAILED', error: known ? (err as Error).message : 'Could not read this file.' },
      });
    }
  } finally {
    await unlink(tempPath).catch(() => null);
  }
}

export interface KnowledgeHit {
  documentId: string;
  documentName: string;
  heading: string | null;
  content: string;
  rank: number;
}

/** Full-text search over a tenant's enabled, ready documents (raw SQL, filtered by "userId"). */
export async function searchKnowledge(userId: string, query: string, limit = 5): Promise<KnowledgeHit[]> {
  const q = query.trim().slice(0, 500);
  if (!q) return [];
  const rows = await prisma.$queryRaw<KnowledgeHit[]>(Prisma.sql`
    SELECT c."documentId", d."name" AS "documentName", c."heading", c."content",
           ts_rank_cd(c."tsv", query)::float AS "rank"
    FROM "KnowledgeChunk" c
    JOIN "KnowledgeDocument" d ON d."id" = c."documentId"
    CROSS JOIN websearch_to_tsquery('simple', ${q}) query
    WHERE c."userId" = ${userId} AND d."userId" = ${userId}
      AND d."enabled" = true AND d."status" = 'READY'
      AND c."tsv" @@ query
    ORDER BY "rank" DESC, c."ord" ASC
    LIMIT ${limit}`);
  if (rows.length) return rows;
  // fallback: any of the longer words appears literally (also when the tsquery has only stop chars)
  const words = [
    ...new Set(
      q
        .toLowerCase()
        .split(/[^\p{L}\p{N}]+/u)
        .filter((w) => w.length >= 3),
    ),
  ].slice(0, 5);
  if (!words.length) return [];
  const likes = words.map((w) => Prisma.sql`c."content" ILIKE ${'%' + w.replace(/[%_\\]/g, '\\$&') + '%'}`);
  return prisma.$queryRaw<KnowledgeHit[]>(Prisma.sql`
    SELECT c."documentId", d."name" AS "documentName", c."heading", c."content", 0::float AS "rank"
    FROM "KnowledgeChunk" c
    JOIN "KnowledgeDocument" d ON d."id" = c."documentId"
    WHERE c."userId" = ${userId} AND d."userId" = ${userId}
      AND d."enabled" = true AND d."status" = 'READY'
      AND (${Prisma.join(likes, ' OR ')})
    ORDER BY c."ord" ASC
    LIMIT ${limit}`);
}

/** Context block for the agent: at most 5 snippets / 6,000 chars, or null. */
export function knowledgeContext(hits: KnowledgeHit[]): string | null {
  if (!hits.length) return null;
  let out = '';
  for (const h of hits.slice(0, 5)) {
    const piece = `[${h.documentName}${h.heading ? ` — ${h.heading}` : ''}]\n${h.content}\n\n`;
    if (out.length + piece.length > 6_000) {
      out += piece.slice(0, 6_000 - out.length);
      break;
    }
    out += piece;
  }
  return out.trim();
}
