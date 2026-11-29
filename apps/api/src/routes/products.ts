import type { FastifyInstance } from 'fastify';
import type { ProductSource } from '@prisma/client';
import {
  productPreviewSchema,
  productSearchSchema,
  productSourcePatchSchema,
  productSourceSchema,
  type ProductColumnMap,
  type ProductSourceDTO,
} from '@cowork/shared';
import { authenticate, user } from '../plugins/auth.js';
import { parse } from '../lib/validate.js';
import { badRequest, HttpError, notFound, paymentRequired } from '../lib/errors.js';
import { isFlagEnabled } from '../services/flags.js';
import { plan } from '../services/plans.js';
import { loadGoogleState, spreadsheetIdFrom } from '../integrations/google.js';
import {
  guessColumnMap,
  ProductSourceError,
  publicCsvUrl,
  readSourceRows,
  searchProducts,
} from '../services/products.js';
import { enqueueProductSync } from '../queue/index.js';

const toDTO = (s: ProductSource): ProductSourceDTO => ({
  id: s.id,
  name: s.name,
  kind: s.kind,
  url:
    s.kind === 'GOOGLE_SHEET'
      ? `https://docs.google.com/spreadsheets/d/${s.spreadsheetId}`
      : (s.csvUrl?.replace(/\/export\?format=csv(&gid=(\d+))?$/, (_m, _g, gid) =>
          gid ? `/edit#gid=${gid}` : '/edit',
        ) ?? null),
  tab: s.tab,
  headerRow: s.headerRow,
  columnMap: s.columnMap as Record<string, string>,
  status: s.status,
  lastSyncedAt: s.lastSyncedAt?.toISOString() ?? null,
  rowCount: s.rowCount,
  error: s.error,
  autoSync: s.autoSync,
  createdAt: s.createdAt.toISOString(),
});

/** "Sync now": 6 per hour per source (single API replica, so memory is enough). */
const manualSyncs = new Map<string, number[]>();
function allowManualSync(sourceId: string) {
  const now = Date.now();
  const recent = (manualSyncs.get(sourceId) ?? []).filter((t) => now - t < 3_600_000);
  if (recent.length >= 6) return false;
  recent.push(now);
  manualSyncs.set(sourceId, recent);
  return true;
}

type Target = { kind: 'GOOGLE_SHEET'; sheet: string; tab?: string } | { kind: 'PUBLIC_CSV'; url: string };

export async function resolveTarget(userId: string, t: Target) {
  try {
    if (t.kind === 'PUBLIC_CSV')
      return { kind: t.kind, csvUrl: publicCsvUrl(t.url), spreadsheetId: null, tab: null };
  } catch (err) {
    if (err instanceof ProductSourceError) throw badRequest(err.message);
    throw err;
  }
  const state = await loadGoogleState(userId);
  if (!state.services.has('googlesheets'))
    throw badRequest(
      'Connect Google with Sheets access first (Integrations page), or use a public sheet link.',
    );
  const spreadsheetId = spreadsheetIdFrom(t.sheet);
  if (!spreadsheetId) throw badRequest('That does not look like a Google Sheets link.');
  return { kind: t.kind, spreadsheetId, tab: t.tab || null, csvUrl: null };
}

export async function productRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticate);
  app.addHook('preHandler', async (req) => {
    if (!(await isFlagEnabled('product_sheets', user(req).id)))
      throw new HttpError(404, 'Products are not available yet', 'FEATURE_OFF');
  });

  app.get('/products/sources', async (req) => {
    const sources = await req.db.productSource.findMany({ orderBy: { createdAt: 'asc' } });
    const limits = plan(user(req).plan).limits;
    const rows = await req.db.productItem.count();
    return {
      sources: sources.map(toDTO),
      usage: {
        sources: { used: sources.length, limit: limits.productSources },
        rows: { used: rows, limit: limits.productRows },
      },
    };
  });

  /** First 10 rows + guessed column map, before saving. */
  app.post(
    '/products/preview',
    { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } },
    async (req) => {
      const input = parse(productPreviewSchema, req.body);
      const target = await resolveTarget(user(req).id, input);
      let rows: string[][];
      try {
        rows = await readSourceRows(user(req).id, target, input.headerRow + 10);
      } catch (err) {
        if (err instanceof ProductSourceError) throw badRequest(err.message);
        throw badRequest('Could not read the sheet. Check the link and that you have access.');
      }
      const headers = (rows[input.headerRow - 1] ?? []).map((h) => h.trim());
      if (!headers.some(Boolean))
        throw badRequest(`Row ${input.headerRow} is empty. Which row has the column titles?`);
      return {
        headers,
        rows: rows.slice(input.headerRow, input.headerRow + 10),
        columnMap: guessColumnMap(headers),
      };
    },
  );

  app.post('/products/sources', async (req, reply) => {
    const input = parse(productSourceSchema, req.body);
    const u = user(req);
    const { productSources } = plan(u.plan).limits;
    if ((await req.db.productSource.count()) >= productSources)
      throw paymentRequired(
        `Your plan allows ${productSources} product catalogue${productSources === 1 ? '' : 's'}.`,
      );
    const target = await resolveTarget(u.id, input);
    const src = await req.db.productSource.create({
      data: {
        userId: u.id,
        name: input.name,
        headerRow: input.headerRow,
        columnMap: input.columnMap as object,
        autoSync: input.autoSync,
        ...target,
      },
    });
    await enqueueProductSync(src.id);
    reply.code(201);
    return { source: toDTO(await req.db.productSource.findUniqueOrThrow({ where: { id: src.id } })) };
  });

  app.patch('/products/sources/:id', async (req) => {
    const { id } = req.params as { id: string };
    const input = parse(productSourcePatchSchema, req.body);
    if (!(await req.db.productSource.findFirst({ where: { id } }))) throw notFound('Catalogue not found');
    const src = await req.db.productSource.update({
      where: { id },
      data: { ...input, columnMap: input.columnMap as ProductColumnMap | undefined },
    });
    if (input.columnMap || input.headerRow) await enqueueProductSync(src.id);
    return { source: toDTO(src) };
  });

  app.post('/products/sources/:id/sync', async (req) => {
    const { id } = req.params as { id: string };
    const src = await req.db.productSource.findFirst({ where: { id } });
    if (!src) throw notFound('Catalogue not found');
    if (!allowManualSync(id))
      throw new HttpError(429, 'You can sync 6 times an hour. Try again later.', 'RATE_LIMITED');
    await enqueueProductSync(id);
    return { source: toDTO(await req.db.productSource.findUniqueOrThrow({ where: { id } })) };
  });

  app.delete('/products/sources/:id', async (req) => {
    const { id } = req.params as { id: string };
    const res = await req.db.productSource.deleteMany({ where: { id } });
    if (!res.count) throw notFound('Catalogue not found');
    return { ok: true };
  });

  app.post('/products/search', async (req) => {
    const input = parse(productSearchSchema, req.body);
    const products = await searchProducts(
      user(req).id,
      input.query,
      { maxPrice: input.maxPrice, category: input.category },
      input.query ? 10 : 50,
    );
    return { products };
  });
}
