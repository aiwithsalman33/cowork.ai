/* global console, process, URL */
/**
 * First-load JavaScript per page, from the production build (docs/OPTIMIZATION.md, F1–F4).
 *
 *   npm run build:shared && npm run build -w @cowork/web
 *   node load/perf/bundle-size.mjs            # table
 *   node load/perf/bundle-size.mjs --json     # machine-readable
 *
 * Reads the prerendered HTML of each page (all pages below are static), takes every
 * <script src="/_next/static/…"> it loads (the noModule polyfill chunk that only old browsers
 * download is excluded), and sums the gzip size of those files. Chunks loaded later by
 * next/dynamic are not part of the first load and are not counted.
 */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const WEB = new URL('../../apps/web/.next/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const PAGES = ['/', '/login', '/dashboard', '/conversations', '/admin', '/agent'];

/** Recognisable libraries, by a string that only appears in their code. */
const MARKERS = [
  ['Sentry', /sentry\.javascript|__SENTRY__/],
  ['recharts', /recharts/],
  ['dagre', /dagre/i],
  ['zod', /ZodError|zod_?\$/],
  ['cmdk', /cmdk-/],
  ['React Flow', /xyflow|react-flow__/],
];

const htmlFor = (page) => join(WEB, 'server', 'app', page === '/' ? 'index.html' : `${page.slice(1)}.html`);

const gz = new Map();
function chunk(src) {
  if (!gz.has(src)) {
    const file = join(WEB, src.replace(/^\/_next\//, '').replace(/\?.*$/, ''));
    const buf = readFileSync(file);
    const text = buf.toString('utf8');
    gz.set(src, {
      raw: buf.length,
      gzip: gzipSync(buf).length,
      libs: MARKERS.filter(([, re]) => re.test(text)).map(([name]) => name),
    });
  }
  return gz.get(src);
}

const rows = [];
for (const page of PAGES) {
  const file = htmlFor(page);
  if (!existsSync(file)) {
    console.error(`missing ${file}: run the production build first`);
    process.exit(1);
  }
  const html = readFileSync(file, 'utf8');
  const srcs = new Set();
  for (const m of html.matchAll(/<script\b([^>]*)>/g)) {
    const attrs = m[1];
    const src = attrs.match(/\bsrc="(\/_next\/static\/[^"]+\.js[^"]*)"/)?.[1];
    if (src && !/\bnoModule\b/i.test(attrs)) srcs.add(src);
  }
  let raw = 0;
  let gzip = 0;
  const libs = new Map();
  for (const src of srcs) {
    const c = chunk(src);
    raw += c.raw;
    gzip += c.gzip;
    for (const l of c.libs) libs.set(l, (libs.get(l) ?? 0) + c.gzip);
  }
  rows.push({ page, chunks: srcs.size, rawKB: raw / 1024, gzipKB: gzip / 1024, libs: [...libs.keys()] });
}

if (process.argv.includes('--json')) {
  console.log(JSON.stringify(rows, null, 2));
} else {
  console.log('| Page | First-load JS (gz) | Raw | Chunks | Contains |');
  console.log('|---|---:|---:|---:|---|');
  for (const r of rows)
    console.log(
      `| \`${r.page}\` | ${r.gzipKB.toFixed(0)} KB | ${r.rawKB.toFixed(0)} KB | ${r.chunks} | ${r.libs.join(', ') || '—'} |`,
    );
}
