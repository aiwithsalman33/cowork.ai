/* global console, process, fetch, FormData, Blob, setTimeout, Buffer */
// Smoke test of the production image (docs/OPTIMIZATION.md B7) against `docker compose up`:
// sign in, inbox (full + incremental thread), Baileys QR, knowledge ingest of a PDF, a DOCX and an
// XLSX, admin overview. Creates its own channel and documents and deletes them again.
//   node load/perf/smoke-image.mjs [--base http://localhost:3000] [--no-qr]
// Signs in as the perf seed tenant (load/perf/seed.ts) and the compose admin.
import ExcelJS from 'exceljs';
import JSZip from 'jszip';

const arg = (name, dflt) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : dflt;
};
const BASE = arg('--base', 'http://localhost:3000');
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function session(email, password) {
  const jar = {};
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: BASE },
    body: JSON.stringify({ email, password }),
  });
  for (const c of res.headers.getSetCookie()) {
    const [kv] = c.split(';');
    const i = kv.indexOf('=');
    jar[kv.slice(0, i)] = kv.slice(i + 1);
  }
  if (!res.ok) throw new Error(`login ${email}: ${res.status} ${await res.text()}`);
  const cookie = Object.entries(jar)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
  return async (method, path, body) => {
    const headers = { cookie, origin: BASE, 'x-csrf-token': jar.pa_csrf ?? '' };
    let payload;
    if (body instanceof FormData) payload = body;
    else if (body !== undefined) {
      headers['content-type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    const r = await fetch(`${BASE}/api${path}`, { method, headers, body: payload });
    const text = await r.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      /* not JSON */
    }
    return { status: r.status, json, text };
  };
}

// ---------- fixtures ----------
function pdfFile(text) {
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    null,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  const stream = `BT /F1 14 Tf 72 720 Td (${text}) Tj ET`;
  objs[3] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  let out = '%PDF-1.4\n';
  const offsets = [];
  objs.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) out += `${String(off).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

async function docxFile(text) {
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
  );
  zip.file(
    '_rels/.rels',
    '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
  );
  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:body></w:document>`,
  );
  return zip.generateAsync({ type: 'nodebuffer' });
}

async function xlsxFile() {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Prices');
  ws.addRow(['Service', 'Price', 'Duration']);
  ws.addRow(['Haircut', '350', '30 min']);
  ws.addRow(['Beard trim', '150', '15 min']);
  ws.addRow(['Smoke-test facial', '900', '45 min']);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

const form = (buf, filename, fields = {}) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.append(k, v);
  f.append('file', new Blob([buf]), filename);
  return f;
};

// ---------- run ----------
const tenant = await session('perf@cowork.local', 'perf-password-123');
const admin = await session(
  process.env.ADMIN_EMAIL ?? 'admin@cowork.local',
  process.env.ADMIN_PASSWORD ?? 'ChangeMe123!',
);

// inbox
const list = await tenant('GET', '/conversations');
check(
  'GET /api/conversations',
  list.status === 200 && list.json.conversations?.length > 0,
  `${list.json?.conversations?.length} rows`,
);
const cid = list.json.conversations[0].id;
const full = await tenant('GET', `/conversations/${cid}/messages`);
check(
  'thread (no params, as before)',
  full.status === 200 && Array.isArray(full.json.messages),
  `${full.json?.messages?.length} msgs`,
);
const page = await tenant('GET', `/conversations/${cid}/messages?limit=50`);
const last = page.json?.messages?.at(-1)?.id;
const poll = await tenant('GET', `/conversations/${cid}/messages?after=${last}`);
check(
  'thread ?limit=50 then ?after=',
  page.status === 200 && poll.status === 200 && poll.json.messages.length === 0,
  `poll ${poll.text.length} B vs full ${full.text.length} B`,
);
const dash = await tenant('GET', '/dashboard');
check('GET /api/dashboard', dash.status === 200 && typeof dash.json.stats?.totalMessages === 'number');

// Baileys QR
if (!process.argv.includes('--no-qr')) {
  const ch = await tenant('POST', '/channels/whatsapp-qr', { name: 'Smoke QR' });
  if (ch.status !== 201) check('Baileys QR channel', false, `${ch.status} ${ch.text.slice(0, 160)}`);
  else {
    let qr = null;
    let state = null;
    for (let i = 0; i < 30 && !qr; i++) {
      await sleep(2000);
      state = (await tenant('GET', `/channels/${ch.json.channel.id}/qr`)).json;
      qr = state?.qr;
    }
    check(
      'Baileys QR code generated',
      Boolean(qr),
      qr ? `${String(qr).slice(0, 24)}…` : JSON.stringify(state),
    );
    await tenant('DELETE', `/channels/${ch.json.channel.id}`);
  }
}

// knowledge ingest
const tag = `smoke${Date.now()}`;
const uploads = [
  [
    'PDF',
    await tenant('POST', '/knowledge/documents', form(pdfFile(`Opening hours ${tag} 9 to 9`), `${tag}.pdf`)),
  ],
  [
    'DOCX',
    await tenant(
      'POST',
      '/knowledge/documents',
      form(await docxFile(`Parking ${tag} behind the shop`), `${tag}.docx`),
    ),
  ],
];
const xlsx = await xlsxFile();
const preview = await tenant(
  'POST',
  '/knowledge/spreadsheets/preview',
  form(xlsx, `${tag}.xlsx`, { headerRow: '1' }),
);
check(
  'XLSX preview (exceljs)',
  preview.status === 200 && preview.json.totalRows === 3,
  `${preview.json?.headers}`,
);
uploads.push([
  'XLSX',
  await tenant(
    'POST',
    '/knowledge/spreadsheets',
    form(xlsx, `${tag}.xlsx`, { purpose: 'INFORMATION', headerRow: '1' }),
  ),
]);
for (const [kind, res] of uploads) {
  if (res.status !== 202) {
    check(`${kind} ingest`, false, `${res.status} ${res.text.slice(0, 160)}`);
    continue;
  }
  const id = res.json.document.id;
  let doc = res.json.document;
  for (let i = 0; i < 30 && doc.status === 'PROCESSING'; i++) {
    await sleep(1000);
    doc = (await tenant('GET', '/knowledge/documents')).json.documents.find((d) => d.id === id) ?? doc;
  }
  check(
    `${kind} ingest`,
    doc.status === 'READY',
    `${doc.status}${doc.error ? `: ${doc.error}` : ''}, ${doc.chunkCount ?? '?'} chunks`,
  );
  await tenant('DELETE', `/knowledge/documents/${id}`);
}

// admin
const ov = await admin('GET', '/admin/overview');
check(
  'admin overview',
  ov.status === 200 && ov.json.series?.length === 30,
  `failedReplies15m=${ov.json?.kpis?.failedReplies15m}`,
);

const failed = results.filter((r) => !r.ok);
console.log(failed.length ? `\n${failed.length} check(s) failed` : '\nall checks passed');
process.exit(failed.length ? 1 : 0);
