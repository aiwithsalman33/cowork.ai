import { Prisma, type ProductSource } from '@prisma/client';
import type { ProductColumnMap, ProductField } from '@cowork/shared';
import { prisma } from '../db/client.js';
import { logger } from '../lib/logger.js';
import { readSheet } from '../integrations/google.js';
import { logEvent } from './audit.js';
import { plan } from './plans.js';

export const CSV_MAX_BYTES = 5 * 1024 * 1024;
const CSV_TIMEOUT_MS = 15_000;

export class ProductSourceError extends Error {}

/* ---------------- column mapping ---------------- */

const GUESS: Record<ProductField, RegExp> = {
  name: /^(product|item|name|title|product name|item name)$/i,
  price: /(price|mrp|rate|cost|amount|₹|rs\.?)/i,
  currency: /^(currency|curr)$/i,
  sku: /^(sku|code|item code|product code|id|product id)$/i,
  stock: /(stock|qty|quantity|inventory|available)/i,
  category: /(category|type|group|section)/i,
  description: /(description|details|desc|about|notes)/i,
  imageUrl: /(image|photo|picture|img)/i,
};

/** Picks a column for each field from the header titles (first match wins, each column once). */
export function guessColumnMap(headers: string[]): ProductColumnMap {
  const map: ProductColumnMap = {};
  const used = new Set<string>();
  for (const field of Object.keys(GUESS) as ProductField[]) {
    const h = headers.find((t) => t.trim() && !used.has(t) && GUESS[field].test(t.trim()));
    if (h) {
      map[field] = h;
      used.add(h);
    }
  }
  // no obvious name column: use the first one
  if (!map.name && headers[0]?.trim()) map.name = headers[0];
  return map;
}

/** "₹1,299", "Rs. 1299.50", "1.299,00 €" (not supported → null), "$12" → number. */
export function parsePrice(raw: unknown): { price: number | null; currency: string | null } {
  const s = String(raw ?? '').trim();
  if (!s) return { price: null, currency: null };
  const currency = /₹|\brs\.?|\binr\b/i.test(s)
    ? 'INR'
    : /\$|\busd\b/i.test(s)
      ? 'USD'
      : /€|\beur\b/i.test(s)
        ? 'EUR'
        : /£|\bgbp\b/i.test(s)
          ? 'GBP'
          : null;
  const m = s.replace(/,/g, '').match(/-?\d+(\.\d+)?/);
  if (!m) return { price: null, currency };
  const n = Number(m[0]);
  return { price: Number.isFinite(n) && n >= 0 && n < 1e10 ? Math.round(n * 100) / 100 : null, currency };
}

function parseStock(raw: unknown): number | null {
  const s = String(raw ?? '')
    .trim()
    .toLowerCase();
  if (!s) return null;
  if (/^(out of stock|sold out|no|none|unavailable)$/.test(s)) return 0;
  if (/^(in stock|yes|available)$/.test(s)) return null;
  const m = s.replace(/,/g, '').match(/-?\d+/);
  return m ? Math.max(0, Math.min(2_000_000_000, Number(m[0]))) : null;
}

/* ---------------- CSV ---------------- */

/** RFC 4180-ish CSV parser (quotes, escaped quotes, CRLF). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else q = false;
      } else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

/**
 * Only public Google Sheets links are accepted; the export URL is built here (never fetched from
 * user input), and redirects may only go to Google's own download hosts.
 */
export function publicCsvUrl(link: string): string {
  let u: URL;
  try {
    u = new URL(link.trim());
  } catch {
    throw new ProductSourceError('Paste a Google Sheets link (https://docs.google.com/spreadsheets/d/…).');
  }
  const m = u.pathname.match(/^\/spreadsheets\/d\/([a-zA-Z0-9-_]{20,})/);
  if (u.protocol !== 'https:' || u.hostname !== 'docs.google.com' || !m)
    throw new ProductSourceError(
      'Only Google Sheets links (https://docs.google.com/spreadsheets/d/…) are supported.',
    );
  const gid = (u.hash.match(/gid=(\d+)/) ?? u.search.match(/gid=(\d+)/))?.[1];
  return `https://docs.google.com/spreadsheets/d/${m[1]}/export?format=csv${gid ? `&gid=${gid}` : ''}`;
}

const ALLOWED_REDIRECT = (host: string) =>
  host === 'docs.google.com' || /^[a-z0-9-]+\.googleusercontent\.com$/.test(host);

export async function fetchPublicCsv(url: string): Promise<string[][]> {
  let current = url;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), CSV_TIMEOUT_MS);
  try {
    for (let hop = 0; hop < 4; hop++) {
      const res = await fetch(current, { redirect: 'manual', signal: ctrl.signal });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        const next = loc ? new URL(loc, current) : null;
        if (!next || next.protocol !== 'https:' || !ALLOWED_REDIRECT(next.hostname))
          throw new ProductSourceError('The sheet link redirected somewhere unexpected.');
        current = next.toString();
        continue;
      }
      if (res.status === 401 || res.status === 403 || res.status === 404)
        throw new ProductSourceError(
          'The sheet is not public. Use "Share → Anyone with the link" or connect Google.',
        );
      if (!res.ok) throw new ProductSourceError(`Google Sheets answered ${res.status}. Try again later.`);
      const type = res.headers.get('content-type') ?? '';
      if (type.includes('text/html'))
        throw new ProductSourceError(
          'The sheet is not public. Use "Share → Anyone with the link" or connect Google.',
        );
      const len = Number(res.headers.get('content-length') ?? 0);
      if (len > CSV_MAX_BYTES) throw new ProductSourceError('The sheet is larger than 5 MB.');
      // read with a hard cap even without content-length
      const reader = res.body?.getReader();
      if (!reader) return [];
      const parts: Uint8Array[] = [];
      let size = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > CSV_MAX_BYTES) {
          await reader.cancel();
          throw new ProductSourceError('The sheet is larger than 5 MB.');
        }
        parts.push(value);
      }
      return parseCsv(Buffer.concat(parts).toString('utf8'));
    }
    throw new ProductSourceError('Too many redirects.');
  } catch (err) {
    if ((err as Error).name === 'AbortError')
      throw new ProductSourceError('The sheet took too long to download.');
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/* ---------------- reading + syncing ---------------- */

export async function readSourceRows(
  userId: string,
  src: Pick<ProductSource, 'kind' | 'spreadsheetId' | 'tab' | 'csvUrl'>,
  maxRows: number,
): Promise<string[][]> {
  if (src.kind === 'PUBLIC_CSV') return (await fetchPublicCsv(src.csvUrl!)).slice(0, maxRows);
  return readSheet(userId, src.spreadsheetId!, src.tab, maxRows);
}

export interface MappedProduct {
  rowIndex: number;
  name: string;
  price: number | null;
  currency: string | null;
  sku: string | null;
  stock: number | null;
  category: string | null;
  description: string | null;
  imageUrl: string | null;
  data: Record<string, string>;
}

const cap = (v: string | undefined, n: number) => (v?.trim() ? v.trim().slice(0, n) : null);

/** Turns sheet rows into products using the column map; rows without a name are skipped. */
export function mapRows(rows: string[][], headerRow: number, map: ProductColumnMap): MappedProduct[] {
  const headers = (rows[headerRow - 1] ?? []).map((h) => h.trim());
  const idx = (f: ProductField) => (map[f] ? headers.indexOf(map[f]!) : -1);
  const col = Object.fromEntries((Object.keys(GUESS) as ProductField[]).map((f) => [f, idx(f)])) as Record<
    ProductField,
    number
  >;
  const out: MappedProduct[] = [];
  rows.slice(headerRow).forEach((r, i) => {
    const get = (f: ProductField) => (col[f] >= 0 ? r[col[f]] : undefined);
    const name = cap(get('name'), 300);
    if (!name) return;
    const { price, currency } = parsePrice(get('price'));
    const img = cap(get('imageUrl'), 1000);
    out.push({
      rowIndex: headerRow + i + 1,
      name,
      price,
      currency: cap(get('currency'), 10)?.toUpperCase() ?? currency,
      sku: cap(get('sku'), 100),
      stock: parseStock(get('stock')),
      category: cap(get('category'), 200),
      description: cap(get('description'), 2000),
      imageUrl: img && /^https:\/\//i.test(img) ? img : null,
      data: Object.fromEntries(
        headers.map((h, j) => [h || `Column ${j + 1}`, String(r[j] ?? '').slice(0, 1000)]).slice(0, 26),
      ),
    });
  });
  return out;
}

/**
 * Pulls the rows and replaces the source's products (rows that disappeared are removed), capped at
 * the plan's productRows limit across all sources.
 */
/** Room left under the plan's productRows limit for one source (other sources count too). */
async function roomFor(src: ProductSource) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: src.userId }, select: { plan: true } });
  const { productRows } = plan(user.plan).limits;
  const others = await prisma.productItem.count({ where: { userId: src.userId, sourceId: { not: src.id } } });
  return Math.max(0, productRows - others);
}

/** Maps rows with the source's column map and replaces its products in one transaction. */
export async function replaceProducts(src: ProductSource, rows: string[][]) {
  const room = await roomFor(src);
  const all = mapRows(rows, src.headerRow, src.columnMap as ProductColumnMap);
  const items = all.slice(0, room);
  await prisma.$transaction([
    prisma.productItem.deleteMany({ where: { sourceId: src.id } }),
    prisma.productItem.createMany({
      data: items.map((p) => ({ ...p, price: p.price, userId: src.userId, sourceId: src.id })),
    }),
    prisma.productSource.update({
      where: { id: src.id },
      data: {
        status: 'READY',
        error:
          all.length > items.length
            ? `Only the first ${items.length} products were kept (plan limit).`
            : null,
        rowCount: items.length,
        lastSyncedAt: new Date(),
      },
    }),
  ]);
  await logEvent(
    src.userId,
    'INFO',
    'products.synced',
    `Synced ${items.length} products from "${src.name}"`,
    {
      sourceId: src.id,
      rows: items.length,
    },
  );
}

export async function syncProductSource(sourceId: string) {
  const src = await prisma.productSource.findUnique({ where: { id: sourceId } });
  if (!src || src.kind === 'FILE_UPLOAD') return;
  await prisma.productSource.update({ where: { id: src.id }, data: { status: 'SYNCING' } });
  try {
    const room = await roomFor(src);
    const rows = await readSourceRows(src.userId, src, Math.min(10_000, room) + src.headerRow + 50);
    await replaceProducts(src, rows);
  } catch (err) {
    const msg =
      err instanceof ProductSourceError
        ? err.message
        : 'Could not read the sheet. Check that Google is still connected and the sheet exists.';
    if (!(err instanceof ProductSourceError))
      logger.warn({ err: (err as Error).message, sourceId }, 'product sync failed');
    await prisma.productSource.update({ where: { id: src.id }, data: { status: 'FAILED', error: msg } });
    await logEvent(
      src.userId,
      'WARN',
      'products.sync_failed',
      `Product sync failed for "${src.name}": ${msg}`,
      {
        sourceId: src.id,
      },
    );
  }
}

/** Auto-sync sources not synced in the last 30 minutes (called from the minute tick). */
export async function dueProductSources(now = new Date(), batch = 5): Promise<string[]> {
  const rows = await prisma.productSource.findMany({
    where: {
      autoSync: true,
      kind: { not: 'FILE_UPLOAD' },
      status: { not: 'SYNCING' },
      OR: [{ lastSyncedAt: null }, { lastSyncedAt: { lt: new Date(now.getTime() - 30 * 60_000) } }],
    },
    select: { id: true },
    orderBy: { lastSyncedAt: { sort: 'asc', nulls: 'first' } },
    // a few per minute keeps the load spread out (staggered)
    take: batch,
  });
  return rows.map((r) => r.id);
}

/* ---------------- search ---------------- */

export interface ProductHit {
  name: string;
  price: number | null;
  currency: string | null;
  sku: string | null;
  stock: number | null;
  category: string | null;
  description: string | null;
  imageUrl: string | null;
}

const SELECT = Prisma.sql`p."name", p."price"::float AS "price", p."currency", p."sku", p."stock", p."category", p."description", p."imageUrl"`;

export async function searchProducts(
  userId: string,
  query: string,
  opts: { maxPrice?: number | null; category?: string | null } = {},
  limit = 10,
): Promise<ProductHit[]> {
  const q = query.trim().slice(0, 300);
  const filters: Prisma.Sql[] = [Prisma.sql`p."userId" = ${userId}`];
  if (opts.maxPrice != null && Number.isFinite(opts.maxPrice))
    filters.push(Prisma.sql`p."price" <= ${opts.maxPrice}`);
  if (opts.category?.trim())
    filters.push(Prisma.sql`p."category" ILIKE ${'%' + opts.category.trim().slice(0, 100) + '%'}`);
  const where = Prisma.join(filters, ' AND ');
  if (!q) {
    return prisma.$queryRaw<ProductHit[]>(
      Prisma.sql`SELECT ${SELECT} FROM "ProductItem" p WHERE ${where} ORDER BY p."name" LIMIT ${limit}`,
    );
  }
  const ranked = await prisma.$queryRaw<ProductHit[]>(Prisma.sql`
    SELECT ${SELECT} FROM "ProductItem" p, websearch_to_tsquery('simple', ${q}) query
    WHERE ${where} AND p."tsv" @@ query
    ORDER BY ts_rank_cd(p."tsv", query) DESC, p."name" LIMIT ${limit}`);
  if (ranked.length) return ranked;
  const words = [
    ...new Set(
      q
        .toLowerCase()
        .split(/[^\p{L}\p{N}]+/u)
        .filter((w) => w.length >= 2),
    ),
  ].slice(0, 5);
  if (!words.length) return [];
  const likes = words.map(
    (w) => Prisma.sql`(p."name" ILIKE ${'%' + w.replace(/[%_\\]/g, '\\$&') + '%'} OR p."sku" ILIKE ${w})`,
  );
  return prisma.$queryRaw<ProductHit[]>(Prisma.sql`
    SELECT ${SELECT} FROM "ProductItem" p
    WHERE ${where} AND (${Prisma.join(likes, ' OR ')})
    ORDER BY p."name" LIMIT ${limit}`);
}

export async function getProduct(userId: string, skuOrName: string): Promise<ProductHit | null> {
  const v = skuOrName.trim().slice(0, 300);
  if (!v) return null;
  const rows = await prisma.$queryRaw<ProductHit[]>(Prisma.sql`
    SELECT ${SELECT} FROM "ProductItem" p
    WHERE p."userId" = ${userId} AND (lower(p."sku") = lower(${v}) OR lower(p."name") = lower(${v}))
    ORDER BY (lower(p."sku") = lower(${v})) DESC LIMIT 1`);
  return rows[0] ?? (await searchProducts(userId, v, {}, 1))[0] ?? null;
}
