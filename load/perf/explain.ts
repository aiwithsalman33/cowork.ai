/**
 * EXPLAIN ANALYZE of the hot queries (docs/OPTIMIZATION.md B1/B2/B3/B5/B6), on the perf seed.
 * Runs the app's REAL code paths in-process, captures the SQL Prisma sends, and re-runs each
 * statement under EXPLAIN (ANALYZE, BUFFERS) with its parameters inlined. LOCAL ONLY.
 *
 *   cd apps/api && DATABASE_URL=postgresql://cowork:cowork@localhost:5433/cowork \
 *     npx tsx ../../load/perf/explain.ts > explain.md
 *
 * Needs load/perf/seed.ts first, and an admin account (ADMIN_EMAIL / ADMIN_PASSWORD, default the
 * docker-compose admin@cowork.local / ChangeMe123!).
 */
import { PrismaClient, type Prisma } from '@prisma/client';

Object.assign(process.env, {
  NODE_ENV: 'test', // silent logger, no pretty transport
  JWT_SECRET: process.env.JWT_SECRET ?? 'perf-explain-jwt-secret-0123456789abcdef',
  ENCRYPTION_KEY: process.env.ENCRYPTION_KEY ?? '0'.repeat(63) + '1',
  QUEUE_ENABLED: 'false',
  WORKERS_ENABLED: 'false',
  BAILEYS_ENABLED: 'false',
  AUTH_RATE_LIMIT_PER_MIN: '1000',
});
const ADMIN_EMAIL = process.env.ADMIN_EMAIL ?? 'admin@cowork.local';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? 'ChangeMe123!';
const PERF_EMAIL = 'perf@cowork.local';
const PERF_PASSWORD = 'perf-password-123';

type Captured = { query: string; params: string };
const log: Captured[] = [];
const client = new PrismaClient({ log: [{ emit: 'event', level: 'query' }] });
client.$on('query' as never, (e: Prisma.QueryEvent) => log.push({ query: e.query, params: e.params }));
// src/db/client.ts reuses this instance (globalThis.prisma)
(globalThis as unknown as { prisma: PrismaClient }).prisma = client;

const raw = new PrismaClient();

function inline(query: string, params: string): string {
  const values = JSON.parse(params) as unknown[];
  return query.replace(/\$(\d+)\b/g, (_, i: string) => {
    const v = values[Number(i) - 1];
    if (v === null || v === undefined) return 'NULL';
    if (typeof v === 'number' || typeof v === 'boolean') return String(v);
    const lit = (x: unknown) => `'${String(x).replace(/'/g, "''")}'`;
    if (Array.isArray(v)) return `ARRAY[${v.map(lit).join(',')}]::text[]`;
    return lit(v);
  });
}

async function capture(fn: () => Promise<unknown>): Promise<Captured[]> {
  const start = log.length;
  await fn();
  await new Promise((r) => setTimeout(r, 50));
  return log.slice(start);
}

async function explain(title: string, statements: Captured[]) {
  console.log(`\n### ${title}\n`);
  let total = 0;
  for (const s of statements) {
    const sql = inline(s.query, s.params);
    const rows = await raw.$queryRawUnsafe<{ 'QUERY PLAN': string }[]>(`EXPLAIN (ANALYZE, BUFFERS) ${sql}`);
    const plan = rows.map((r) => r['QUERY PLAN']);
    const ms = Number(plan.find((l) => l.startsWith('Execution Time'))?.match(/[\d.]+/)?.[0] ?? 0);
    total += ms;
    console.log('```sql');
    console.log(sql.replace(/"public"\./g, '').slice(0, 600));
    console.log('```');
    console.log('```');
    console.log(plan.join('\n'));
    console.log('```');
  }
  console.log(`\n**${title}: ${statements.length} statement(s), ${total.toFixed(2)} ms total execution**`);
  return total;
}

const touches = (table: string) => (c: Captured) => c.query.includes(`"${table}"`);
const notAuth = (c: Captured) =>
  !/FROM "public"\."(User|RefreshToken|FeatureFlag|PlanSetting)"/.test(c.query);

async function main() {
  const { buildApp } = await import('../../apps/api/src/app.js');
  const { messagesThisMonth } = await import('../../apps/api/src/services/plan.js');
  const { contactGate } = await import('../../apps/api/src/services/contact-limits.js');
  const app = await buildApp();
  await app.ready();

  const login = async (email: string, password: string) => {
    const res = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email, password } });
    if (res.statusCode !== 200) throw new Error(`login ${email}: ${res.statusCode} ${res.body}`);
    return Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));
  };
  const tenant = await login(PERF_EMAIL, PERF_PASSWORD);
  const admin = await login(ADMIN_EMAIL, ADMIN_PASSWORD);
  const get = (cookies: Record<string, string>, url: string) =>
    app.inject({ method: 'GET', url, cookies }).then((r) => {
      if (r.statusCode !== 200) throw new Error(`${url}: ${r.statusCode} ${r.body.slice(0, 200)}`);
      return r;
    });

  const user = await raw.user.findUniqueOrThrow({ where: { email: PERF_EMAIL } });
  // the busiest customer (most AI replies in the last day): the worst case for contactGate
  const [busiest] = await raw.$queryRaw<{ contactId: string }[]>`
    SELECT c."contactId" FROM "Message" m JOIN "Conversation" c ON c.id = m."conversationId"
    WHERE m."userId" = ${user.id} AND m.direction = 'OUT' AND m.role = 'ASSISTANT'
      AND m."createdAt" >= now() - interval '1 day'
    GROUP BY 1 ORDER BY count(*) DESC LIMIT 1`;
  const contact = await raw.contact.findUniqueOrThrow({ where: { id: busiest!.contactId } });
  const convo = await raw.conversation.findFirstOrThrow({ where: { contactId: contact.id } });

  // warm caches once so every plan is measured hot
  await messagesThisMonth(user.id);
  await get(tenant, '/api/conversations');
  await get(tenant, '/api/dashboard');

  const totals: Record<string, number> = {};
  console.log(`# EXPLAIN ANALYZE on the perf seed (${new Date().toISOString()})`);

  totals.messagesThisMonth = await explain(
    'messagesThisMonth (quota check on every inbound message)',
    await capture(() => messagesThisMonth(user.id)),
  );
  totals.contactGate = await explain(
    'contactGate (per-customer reply limit on every inbound message)',
    (await capture(() => contactGate(user.id, user.plan, contact))).filter(touches('Message')),
  );
  totals.inboxList = await explain(
    'Inbox list: GET /api/conversations',
    (await capture(() => get(tenant, '/api/conversations'))).filter(notAuth),
  );
  const threadRes = await get(tenant, `/api/conversations/${convo.id}/messages`);
  totals.thread = await explain(
    'Open chat: GET /api/conversations/:id/messages (first load)',
    (await capture(() => get(tenant, `/api/conversations/${convo.id}/messages`))).filter(notAuth),
  );
  const msgs = (threadRes.json() as { messages: { id: string }[] }).messages;
  const lastId = msgs[msgs.length - 1]?.id;
  if (lastId) {
    const poll = await capture(() =>
      app
        .inject({
          method: 'GET',
          url: `/api/conversations/${convo.id}/messages?after=${lastId}`,
          cookies: tenant,
        })
        .then((r) => r.statusCode),
    );
    totals.threadPoll = await explain(
      'Open chat poll: GET /api/conversations/:id/messages?after=<last id>',
      poll.filter(notAuth),
    );
  }
  // measure the queries, not the 60 s cache (B2); main has no cache module
  await import('../../apps/api/src/services/dashboard-cache.js')
    .then((m) => m.clearDashboardCache())
    .catch(() => undefined);
  totals.dashboard = await explain(
    'Dashboard: GET /api/dashboard (Message table only)',
    (await capture(() => get(tenant, '/api/dashboard'))).filter(touches('Message')),
  );
  await import('../../apps/api/src/routes/admin/index.js')
    .then((m: { clearAdminOverviewCache?: () => void }) => m.clearAdminOverviewCache?.())
    .catch(() => undefined);
  totals.adminSeries = await explain(
    'Admin overview: 30-day message series',
    (await capture(() => get(admin, '/api/admin/overview'))).filter(
      (c) => c.query.includes('"Message"') && c.query.includes('date_trunc'),
    ),
  );

  console.log('\n## Totals (ms of execution, hot cache)\n');
  console.log('| Query | ms |\n|---|---:|');
  for (const [k, v] of Object.entries(totals)) console.log(`| ${k} | ${v.toFixed(2)} |`);
  await app.close();
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await client.$disconnect();
    await raw.$disconnect();
  });
