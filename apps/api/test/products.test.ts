import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  dueProductSources,
  getProduct,
  guessColumnMap,
  mapRows,
  parseCsv,
  parsePrice,
  publicCsvUrl,
  searchProducts,
} from '../src/services/products.js';
import { buildAgentPrompt } from '../src/agent/runtime.js';
import { call, prisma, signup, type Session } from './helpers.js';

const SHEET = 'https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789/edit#gid=42';
const CSV = `Product,MRP,SKU,Stock,Category,Description
Red cotton saree,"₹1,299",SR-01,5,Sarees,Handloom cotton
Blue silk saree,Rs. 4500,SR-02,0,Sarees,Pure silk with zari
Kids kurta,₹499,KK-07,12,Kids,Festive wear
,₹10,EMPTY,1,Misc,row without a name
`;

function stubCsv(body = CSV, opts: { status?: number; location?: string; type?: string } = {}) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
    if (opts.location)
      return new Response(null, { status: opts.status ?? 302, headers: { location: opts.location } });
    return new Response(body, {
      status: opts.status ?? 200,
      headers: { 'content-type': opts.type ?? 'text/csv' },
    });
  });
}

afterEach(() => vi.restoreAllMocks());

const source = (overrides: Record<string, unknown> = {}) => ({
  kind: 'PUBLIC_CSV',
  url: SHEET,
  name: 'Catalogue',
  columnMap: {
    name: 'Product',
    price: 'MRP',
    sku: 'SKU',
    stock: 'Stock',
    category: 'Category',
    description: 'Description',
  },
  ...overrides,
});

async function addSource(s: Session, body = source()) {
  return call(s, 'POST', '/api/products/sources', body);
}

describe('products: parsing', () => {
  it('parses Indian and other price formats', () => {
    expect(parsePrice('₹1,299')).toEqual({ price: 1299, currency: 'INR' });
    expect(parsePrice('Rs. 1299.50')).toEqual({ price: 1299.5, currency: 'INR' });
    expect(parsePrice('$12')).toEqual({ price: 12, currency: 'USD' });
    expect(parsePrice('450')).toEqual({ price: 450, currency: null });
    expect(parsePrice('call us')).toEqual({ price: null, currency: null });
    expect(parsePrice('')).toEqual({ price: null, currency: null });
  });

  it('guesses the column map and maps rows (skipping rows without a name)', () => {
    const rows = parseCsv(CSV);
    const map = guessColumnMap(rows[0]!);
    expect(map).toMatchObject({
      name: 'Product',
      price: 'MRP',
      sku: 'SKU',
      stock: 'Stock',
      category: 'Category',
    });
    const items = mapRows(rows, 1, map);
    expect(items).toHaveLength(3);
    expect(items[0]).toMatchObject({
      rowIndex: 2,
      name: 'Red cotton saree',
      price: 1299,
      currency: 'INR',
      stock: 5,
    });
    expect(items[1]!.stock).toBe(0);
  });

  it('parses quoted CSV cells', () => {
    expect(parseCsv('a,"b, c","say ""hi"""\r\n1,2,3')).toEqual([
      ['a', 'b, c', 'say "hi"'],
      ['1', '2', '3'],
    ]);
  });
});

describe('products: public CSV allow-list', () => {
  it('only accepts docs.google.com spreadsheet links and builds the export URL itself', () => {
    expect(publicCsvUrl(SHEET)).toBe(
      'https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789/export?format=csv&gid=42',
    );
    for (const bad of [
      'https://evil.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789',
      'http://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789',
      'https://docs.google.com.evil.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789',
      'https://127.0.0.1/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789',
      'https://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789',
      'not a url',
    ])
      expect(() => publicCsvUrl(bad), bad).toThrow();
  });

  it('refuses redirects to other hosts and private IPs, and non-public sheets', async () => {
    const s = await signup();
    stubCsv('', { location: 'http://169.254.169.254/latest/meta-data' });
    const r1 = await call(s, 'POST', '/api/products/preview', { kind: 'PUBLIC_CSV', url: SHEET });
    expect(r1.statusCode).toBe(400);
    expect(r1.json().error).toMatch(/redirected/);
    vi.restoreAllMocks();
    stubCsv('', { location: 'https://evil.example.com/x.csv' });
    expect(
      (await call(s, 'POST', '/api/products/preview', { kind: 'PUBLIC_CSV', url: SHEET })).statusCode,
    ).toBe(400);
    vi.restoreAllMocks();
    stubCsv('<html>sign in</html>', { type: 'text/html' });
    const r3 = await call(s, 'POST', '/api/products/preview', { kind: 'PUBLIC_CSV', url: SHEET });
    expect(r3.json().error).toMatch(/not public/);
  });

  it('follows a redirect to googleusercontent.com and previews with a guessed map', async () => {
    const s = await signup();
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.startsWith('https://docs.google.com/'))
        return new Response(null, {
          status: 307,
          headers: { location: 'https://doc-0s-sheets.googleusercontent.com/x' },
        });
      return new Response(CSV, { headers: { 'content-type': 'text/csv' } });
    });
    const res = await call(s, 'POST', '/api/products/preview', { kind: 'PUBLIC_CSV', url: SHEET });
    expect(res.statusCode).toBe(200);
    expect(res.json().headers[0]).toBe('Product');
    expect(res.json().rows).toHaveLength(4);
    expect(res.json().columnMap.price).toBe('MRP');
    expect(spy).toHaveBeenCalledTimes(2);
  });
});

describe('products: sync, search and agent', () => {
  it('syncs, searches with filters, gets by SKU, and re-sync removes missing rows', async () => {
    const s = await signup();
    stubCsv();
    const res = await addSource(s);
    expect(res.statusCode).toBe(201);
    expect(res.json().source).toMatchObject({ status: 'READY', rowCount: 3 });

    const hits = await searchProducts(s.userId, 'silk saree');
    expect(hits[0]).toMatchObject({ name: 'Blue silk saree', price: 4500, stock: 0, sku: 'SR-02' });
    expect((await searchProducts(s.userId, 'saree', { maxPrice: 2000 })).map((h) => h.name)).toEqual([
      'Red cotton saree',
    ]);
    expect((await searchProducts(s.userId, '', { category: 'kids' })).map((h) => h.name)).toEqual([
      'Kids kurta',
    ]);
    expect((await getProduct(s.userId, 'kk-07'))?.name).toBe('Kids kurta');
    const api = await call(s, 'POST', '/api/products/search', { query: 'kurta' });
    expect(api.json().products).toHaveLength(1);

    vi.restoreAllMocks();
    stubCsv('Product,MRP\nKids kurta,₹549\n');
    const id = res.json().source.id;
    const sync = await call(s, 'POST', `/api/products/sources/${id}/sync`);
    expect(sync.json().source.rowCount).toBe(1);
    expect(await searchProducts(s.userId, 'saree')).toHaveLength(0);
    expect((await getProduct(s.userId, 'Kids kurta'))?.price).toBe(549);
    const log = await prisma.eventLog.findFirst({ where: { userId: s.userId, type: 'products.synced' } });
    expect(log).toBeTruthy();
  });

  it('records a failed sync with a clear message', async () => {
    const s = await signup();
    stubCsv('', { status: 404 });
    const res = await addSource(s);
    expect(res.json().source.status).toBe('FAILED');
    expect(res.json().source.error).toMatch(/not public/);
    expect(await prisma.eventLog.count({ where: { userId: s.userId, type: 'products.sync_failed' } })).toBe(
      1,
    );
  });

  it('limits sources and rows by plan, and "Sync now" to 6 an hour', async () => {
    const s = await signup();
    stubCsv(`Product,MRP\n${Array.from({ length: 600 }, (_, i) => `Item ${i},${i}`).join('\n')}\n`);
    const res = await addSource(s, source({ columnMap: { name: 'Product', price: 'MRP' } }));
    expect(res.json().source.rowCount).toBe(500); // trial limit
    expect(res.json().source.error).toMatch(/plan limit/);
    expect((await addSource(s)).statusCode).toBe(402); // 1 source on trial
    const id = res.json().source.id;
    for (let i = 0; i < 6; i++)
      expect((await call(s, 'POST', `/api/products/sources/${id}/sync`)).statusCode).toBe(200);
    expect((await call(s, 'POST', `/api/products/sources/${id}/sync`)).statusCode).toBe(429);
  });

  it('validates input and requires Google for GOOGLE_SHEET sources', async () => {
    const s = await signup();
    expect((await addSource(s, source({ columnMap: { price: 'MRP' } }))).statusCode).toBe(400);
    expect((await addSource(s, source({ url: 'https://evil.com/x.csv' }))).statusCode).toBe(400);
    const g = await addSource(s, { ...source(), kind: 'GOOGLE_SHEET', sheet: SHEET } as never);
    expect(g.statusCode).toBe(400);
    expect(g.json().error).toMatch(/Connect Google/);
  });

  it('is invisible to other tenants', async () => {
    const a = await signup();
    const b = await signup();
    stubCsv();
    const id = (await addSource(a)).json().source.id;
    expect(await searchProducts(b.userId, 'saree')).toHaveLength(0);
    expect(await getProduct(b.userId, 'SR-01')).toBeNull();
    expect((await call(b, 'GET', '/api/products/sources')).json().sources).toHaveLength(0);
    expect((await call(b, 'POST', `/api/products/sources/${id}/sync`)).statusCode).toBe(404);
    expect((await call(b, 'PATCH', `/api/products/sources/${id}`, { autoSync: false })).statusCode).toBe(404);
    expect((await call(b, 'DELETE', `/api/products/sources/${id}`)).statusCode).toBe(404);
    expect((await call(b, 'POST', '/api/products/search', { query: 'saree' })).json().products).toHaveLength(
      0,
    );
  });

  it('offers product tools and the price rule only when the tenant has products', async () => {
    const s = await signup();
    const before = await buildAgentPrompt(s.userId, { channel: 'Telegram' });
    expect(before.tools.map((t) => t.name)).not.toContain('search_products');
    expect(before.system).not.toContain('## Products');
    stubCsv();
    await addSource(s);
    const after = await buildAgentPrompt(s.userId, { channel: 'Telegram' });
    expect(after.tools.map((t) => t.name)).toEqual(
      expect.arrayContaining(['search_products', 'get_product']),
    );
    expect(after.system).toContain('out of stock');
  });

  it('auto-sync picks sources not synced for 30 minutes', async () => {
    const s = await signup();
    stubCsv();
    const id = (await addSource(s)).json().source.id;
    expect(await dueProductSources(new Date(), 10_000)).not.toContain(id);
    await prisma.productSource.update({
      where: { id },
      data: { lastSyncedAt: new Date(Date.now() - 31 * 60_000) },
    });
    expect(await dueProductSources(new Date(), 10_000)).toContain(id);
    await call(s, 'PATCH', `/api/products/sources/${id}`, { autoSync: false });
    expect(await dueProductSources(new Date(), 10_000)).not.toContain(id);
  });
});
