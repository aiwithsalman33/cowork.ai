import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import multipart from '@fastify/multipart';
import {
  knowledgeSearchSchema,
  knowledgeSheetSchema,
  knowledgeSourcePatchSchema,
  productColumnMapSchema,
  spreadsheetPreviewFieldsSchema,
  spreadsheetUploadSchema,
  type KnowledgeDocumentDTO,
  type ProductColumnMap,
} from '@cowork/shared';
import type { KnowledgeDocument } from '@prisma/client';
import { authenticate, user } from '../plugins/auth.js';
import { parse } from '../lib/validate.js';
import { badRequest, HttpError, notFound, paymentRequired } from '../lib/errors.js';
import { isFlagEnabled } from '../services/flags.js';
import { plan } from '../services/plans.js';
import {
  detectKind,
  KNOWLEDGE_MAX_BYTES,
  knowledgeContext,
  MIME,
  searchKnowledge,
} from '../services/knowledge.js';
import {
  detectTabular,
  parseTabular,
  SHEET_MAX_BYTES,
  TabularError,
  type TabularKind,
} from '../services/tabular.js';
import { guessColumnMap, searchProducts } from '../services/products.js';
import { enqueueKnowledge } from '../queue/index.js';
import { resolveTarget } from './products.js';

const SHEET_MIME: Record<TabularKind, string> = {
  csv: 'text/csv',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

export const toDocumentDTO = (d: KnowledgeDocument): KnowledgeDocumentDTO => ({
  id: d.id,
  name: d.name,
  mimeType: d.mimeType,
  sizeBytes: d.sizeBytes,
  status: d.status,
  error: d.error,
  pages: d.pages,
  charCount: d.charCount,
  chunkCount: d.chunkCount,
  enabled: d.enabled,
  sourceKind: d.sourceKind,
  sourceUrl:
    d.sourceKind === 'GOOGLE_SHEET'
      ? `https://docs.google.com/spreadsheets/d/${d.sourceRef}`
      : d.sourceKind === 'PUBLIC_SHEET'
        ? (d.sourceRef?.replace(/\/export\?format=csv.*$/, '/edit') ?? null)
        : null,
  rowCount: d.rowCount,
  autoSync: d.autoSync,
  lastSyncedAt: d.lastSyncedAt?.toISOString() ?? null,
  createdAt: d.createdAt.toISOString(),
});

/** Reads one uploaded file plus its text fields (fields may come before or after the file). */
async function readUpload(req: FastifyRequest, maxBytes: number) {
  const fields: Record<string, string> = {};
  let buf: Buffer | null = null;
  let filename = '';
  try {
    for await (const part of req.parts()) {
      if (part.type === 'file') {
        if (buf) {
          await part.toBuffer().catch(() => null);
          continue;
        }
        buf = await part.toBuffer();
        if (part.file.truncated) buf = null;
        filename = (part.filename || 'file').slice(0, 200);
      } else if (typeof part.value === 'string') {
        fields[part.fieldname] = part.value.slice(0, 5000);
      }
    }
  } catch {
    throw new HttpError(
      413,
      `File is larger than ${Math.round(maxBytes / 1024 / 1024)} MB`,
      'FILE_TOO_LARGE',
    );
  }
  if (!buf) throw badRequest('Attach one file');
  if (!buf.length) throw badRequest('The file is empty');
  return { buf, filename, fields };
}

async function saveTemp(buf: Buffer) {
  const tempPath = join(tmpdir(), `kdoc-${randomUUID()}`);
  await writeFile(tempPath, buf, { mode: 0o600 });
  return tempPath;
}

function tabularKindOf(buf: Buffer, filename: string): TabularKind {
  const kind = detectTabular(buf, filename);
  if (kind === 'xls')
    throw new HttpError(
      422,
      'Old .xls files are not supported. Please save as .xlsx or .csv.',
      'UNSUPPORTED_TYPE',
    );
  if (!kind) throw new HttpError(422, 'Upload a CSV or Excel (.xlsx) file.', 'UNSUPPORTED_TYPE');
  return kind;
}

export async function knowledgeRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticate);
  app.addHook('preHandler', async (req) => {
    if (!(await isFlagEnabled('knowledge_docs', user(req).id)))
      throw new HttpError(404, 'Knowledge sources are turned off', 'FEATURE_OFF');
  });
  await app.register(multipart, {
    limits: {
      fileSize: Math.max(KNOWLEDGE_MAX_BYTES, SHEET_MAX_BYTES),
      files: 1,
      fields: 10,
      parts: 12,
      fieldSize: 5000,
    },
  });

  /** 20 uploads per hour per user (counted in the DB: the rate-limit hook runs before sign-in is known). */
  async function uploadGate(req: FastifyRequest, countsAsDocument = true) {
    const recent = await req.db.knowledgeDocument.count({
      where: { createdAt: { gt: new Date(Date.now() - 3_600_000) } },
    });
    const recentProducts = await req.db.productSource.count({
      where: { createdAt: { gt: new Date(Date.now() - 3_600_000) } },
    });
    if (recent + recentProducts >= 20)
      throw new HttpError(429, 'Too many uploads. Try again in an hour.', 'RATE_LIMITED');
    if (countsAsDocument) {
      const { knowledgeDocs } = plan(user(req).plan).limits;
      if ((await req.db.knowledgeDocument.count()) >= knowledgeDocs)
        throw paymentRequired(`Your plan allows ${knowledgeDocs} knowledge sources. Delete one or upgrade.`);
    }
  }

  async function usage(req: FastifyRequest) {
    const limits = plan(user(req).plan).limits;
    const [docs, chars, sources, rows] = await Promise.all([
      req.db.knowledgeDocument.count(),
      req.db.knowledgeDocument.aggregate({ where: { status: 'READY' }, _sum: { charCount: true } }),
      req.db.productSource.count(),
      req.db.productItem.count(),
    ]);
    return {
      docs: { used: docs, limit: limits.knowledgeDocs },
      chars: { used: chars._sum.charCount ?? 0, limit: limits.knowledgeChars },
      productSources: { used: sources, limit: limits.productSources },
      rows: { used: rows, limit: limits.productRows },
    };
  }

  app.get('/knowledge/documents', async (req) => {
    const docs = await req.db.knowledgeDocument.findMany({ orderBy: { createdAt: 'desc' } });
    const u = await usage(req);
    return { documents: docs.map(toDocumentDTO), usage: { docs: u.docs, chars: u.chars } };
  });

  /** Every source in one list: documents, spreadsheet files and linked sheets (Information) and catalogues (Products). */
  app.get('/knowledge/sources', async (req) => {
    const [docs, catalogues] = await Promise.all([
      req.db.knowledgeDocument.findMany({ orderBy: { createdAt: 'desc' } }),
      req.db.productSource.findMany({ orderBy: { createdAt: 'desc' } }),
    ]);
    return {
      documents: docs.map(toDocumentDTO),
      productSources: catalogues.map((s) => ({
        id: s.id,
        name: s.name,
        kind: s.kind,
        status: s.status,
        rowCount: s.rowCount,
        error: s.error,
        autoSync: s.autoSync,
        lastSyncedAt: s.lastSyncedAt?.toISOString() ?? null,
        createdAt: s.createdAt.toISOString(),
      })),
      usage: await usage(req),
    };
  });

  /** Document upload (PDF / DOCX / TXT / MD) -> Information. */
  app.post('/knowledge/documents', async (req, reply) => {
    await uploadGate(req);
    const { buf, filename } = await readUpload(req, KNOWLEDGE_MAX_BYTES);
    if (buf.length > KNOWLEDGE_MAX_BYTES)
      throw new HttpError(413, 'File is larger than 10 MB', 'FILE_TOO_LARGE');
    if (/\.(csv|tsv|xlsx|xls)$/i.test(filename) || detectTabular(buf, filename) === 'xlsx')
      throw new HttpError(
        422,
        'Spreadsheets go through "Add knowledge → Spreadsheet file".',
        'UNSUPPORTED_TYPE',
      );
    const kind = detectKind(buf, filename);
    if (kind === 'doc')
      throw new HttpError(
        422,
        'Old .doc files are not supported. Save it as .docx or PDF and try again.',
        'UNSUPPORTED_TYPE',
      );
    if (!kind) throw new HttpError(422, 'Upload a PDF, DOCX, TXT or MD file.', 'UNSUPPORTED_TYPE');
    const doc = await req.db.knowledgeDocument.create({
      data: { userId: user(req).id, name: filename, mimeType: MIME[kind], sizeBytes: buf.length },
    });
    await enqueueKnowledge(doc.id, await saveTemp(buf), kind);
    reply.code(202);
    return {
      document: toDocumentDTO(await req.db.knowledgeDocument.findUniqueOrThrow({ where: { id: doc.id } })),
    };
  });

  /** Spreadsheet preview: sheet names, the title row, 10 rows and a guessed product column map. Nothing is stored. */
  app.post('/knowledge/spreadsheets/preview', async (req) => {
    const { buf, filename, fields } = await readUpload(req, SHEET_MAX_BYTES);
    const opts = parse(spreadsheetPreviewFieldsSchema, fields);
    const kind = tabularKindOf(buf, filename);
    let parsed: { sheets: string[]; rows: string[][] };
    try {
      parsed = await parseTabular(buf, kind, opts.sheet);
    } catch (err) {
      if (err instanceof TabularError) throw badRequest(err.message);
      throw err;
    }
    const headers = (parsed.rows[opts.headerRow - 1] ?? []).map((h) => h.trim());
    if (!headers.some(Boolean))
      throw badRequest(`Row ${opts.headerRow} is empty. Which row has the column titles?`);
    return {
      kind,
      sheets: parsed.sheets,
      headers,
      rows: parsed.rows.slice(opts.headerRow, opts.headerRow + 10),
      totalRows: Math.max(0, parsed.rows.length - opts.headerRow),
      columnMap: guessColumnMap(headers),
    };
  });

  /** Spreadsheet upload (CSV / XLSX) as Information or Products. Parsed in the knowledge-ingest job. */
  app.post('/knowledge/spreadsheets', async (req, reply) => {
    const { buf, filename, fields } = await readUpload(req, SHEET_MAX_BYTES);
    const input = parse(spreadsheetUploadSchema, fields);
    const kind = tabularKindOf(buf, filename);
    const u = user(req);
    const name = input.name || filename;

    if (input.purpose === 'INFORMATION') {
      await uploadGate(req);
      const doc = await req.db.knowledgeDocument.create({
        data: {
          userId: u.id,
          name,
          mimeType: SHEET_MIME[kind],
          sizeBytes: buf.length,
          sourceKind: 'SHEET_FILE',
          sourceRef: input.sheet || null,
          headerRow: input.headerRow,
        },
      });
      await enqueueKnowledge(doc.id, await saveTemp(buf), kind);
      reply.code(202);
      return {
        document: toDocumentDTO(await req.db.knowledgeDocument.findUniqueOrThrow({ where: { id: doc.id } })),
      };
    }

    // Products
    let columnMap: ProductColumnMap;
    try {
      columnMap = JSON.parse(input.columnMap ?? 'null') as ProductColumnMap;
    } catch {
      throw badRequest('Invalid column map');
    }
    const check = productColumnMapSchema.safeParse(columnMap);
    if (!check.success) throw badRequest('Choose the column with the product name');
    columnMap = check.data;
    let sourceId = input.sourceId;
    if (sourceId) {
      const existing = await req.db.productSource.findFirst({ where: { id: sourceId, kind: 'FILE_UPLOAD' } });
      if (!existing) throw notFound('Catalogue not found');
      await req.db.productSource.update({
        where: { id: sourceId },
        data: {
          status: 'SYNCING',
          error: null,
          headerRow: input.headerRow,
          tab: input.sheet || null,
          columnMap: columnMap as object,
        },
      });
    } else {
      await uploadGate(req, false);
      const { productSources } = plan(u.plan).limits;
      if ((await req.db.productSource.count()) >= productSources)
        throw paymentRequired(
          `Your plan allows ${productSources} product catalogue${productSources === 1 ? '' : 's'}.`,
        );
      const src = await req.db.productSource.create({
        data: {
          userId: u.id,
          name: name.slice(0, 60),
          kind: 'FILE_UPLOAD',
          tab: input.sheet || null,
          headerRow: input.headerRow,
          columnMap: columnMap as object,
          status: 'SYNCING',
          autoSync: false,
        },
      });
      sourceId = src.id;
    }
    await enqueueKnowledge(sourceId, await saveTemp(buf), `product:${kind}`);
    reply.code(202);
    const src = await req.db.productSource.findUniqueOrThrow({ where: { id: sourceId } });
    return {
      productSource: {
        id: src.id,
        name: src.name,
        status: src.status,
        rowCount: src.rowCount,
        error: src.error,
      },
    };
  });

  /** A linked Google Sheet / public sheet used as Information (re-synced every 30 minutes). */
  app.post('/knowledge/sheets', async (req, reply) => {
    const input = parse(knowledgeSheetSchema, req.body);
    await uploadGate(req);
    const target = await resolveTarget(user(req).id, input);
    const doc = await req.db.knowledgeDocument.create({
      data: {
        userId: user(req).id,
        name: input.name,
        mimeType: 'text/csv',
        sizeBytes: 0,
        sourceKind: target.kind === 'PUBLIC_CSV' ? 'PUBLIC_SHEET' : 'GOOGLE_SHEET',
        sourceRef: target.kind === 'PUBLIC_CSV' ? target.csvUrl : target.spreadsheetId,
        sourceTab: target.tab,
        headerRow: input.headerRow,
        autoSync: input.autoSync,
      },
    });
    await enqueueKnowledge(doc.id, '', 'sync-sheet');
    reply.code(202);
    return {
      document: toDocumentDTO(await req.db.knowledgeDocument.findUniqueOrThrow({ where: { id: doc.id } })),
    };
  });

  /** "Sync now" for a linked sheet: 6 per hour per source. */
  const manualSyncs = new Map<string, number[]>();
  app.post('/knowledge/documents/:id/sync', async (req) => {
    const { id } = req.params as { id: string };
    const doc = await req.db.knowledgeDocument.findFirst({ where: { id } });
    if (!doc) throw notFound('Source not found');
    if (doc.sourceKind !== 'GOOGLE_SHEET' && doc.sourceKind !== 'PUBLIC_SHEET')
      throw badRequest('Only linked sheets can be synced. Upload the file again instead.');
    const now = Date.now();
    const recent = (manualSyncs.get(id) ?? []).filter((t) => now - t < 3_600_000);
    if (recent.length >= 6)
      throw new HttpError(429, 'You can sync 6 times an hour. Try again later.', 'RATE_LIMITED');
    manualSyncs.set(id, [...recent, now]);
    await enqueueKnowledge(id, '', 'sync-sheet');
    return { document: toDocumentDTO(await req.db.knowledgeDocument.findUniqueOrThrow({ where: { id } })) };
  });

  app.patch('/knowledge/documents/:id', async (req) => {
    const { id } = req.params as { id: string };
    const input = parse(knowledgeSourcePatchSchema, req.body);
    if (!(await req.db.knowledgeDocument.findFirst({ where: { id } }))) throw notFound('Document not found');
    return { document: toDocumentDTO(await req.db.knowledgeDocument.update({ where: { id }, data: input })) };
  });

  app.delete('/knowledge/documents/:id', async (req) => {
    const { id } = req.params as { id: string };
    const res = await req.db.knowledgeDocument.deleteMany({ where: { id } });
    if (!res.count) throw notFound('Document not found');
    return { ok: true };
  });

  app.get('/knowledge/documents/:id/preview', async (req) => {
    const { id } = req.params as { id: string };
    const doc = await req.db.knowledgeDocument.findFirst({ where: { id } });
    if (!doc) throw notFound('Document not found');
    const chunks = await req.db.knowledgeChunk.findMany({
      where: { documentId: id },
      orderBy: { ord: 'asc' },
      take: 20,
      select: { ord: true, heading: true, content: true },
    });
    return { document: toDocumentDTO(doc), chunks };
  });

  app.post('/knowledge/search', async (req) => {
    const { query } = parse(knowledgeSearchSchema, req.body);
    return { results: await searchKnowledge(user(req).id, query, 5) };
  });

  /** Test tab: exactly what the AI would receive for this question (snippets block + products). */
  app.post('/knowledge/test', async (req) => {
    const { query } = parse(knowledgeSearchSchema, req.body);
    const u = user(req);
    const [snippets, products] = await Promise.all([
      searchKnowledge(u.id, query, 5),
      (await isFlagEnabled('product_sheets', u.id))
        ? searchProducts(u.id, query, {}, 10)
        : Promise.resolve([]),
    ]);
    return { snippets, context: knowledgeContext(snippets), products };
  });
}
