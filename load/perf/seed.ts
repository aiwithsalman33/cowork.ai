/**
 * Performance seed (docs/OPTIMIZATION.md): ONE tenant with 100k messages in 500 conversations.
 * LOCAL / STAGING ONLY. It deletes and recreates the tenant perf@cowork.local and its data.
 *
 *   docker compose up -d db
 *   cd apps/api && DATABASE_URL=postgresql://cowork:cowork@localhost:5433/cowork npx tsx ../../load/perf/seed.ts
 *
 * Deterministic (setseed), so "before" and "after" runs measure the same rows.
 * Sign in as perf@cowork.local / perf-password-123 (Growth plan, active for 30 days).
 */
import { PrismaClient } from '@prisma/client';
import { hash } from '@node-rs/argon2';

export const PERF_EMAIL = 'perf@cowork.local';
export const PERF_PASSWORD = 'perf-password-123';
const MESSAGES = Number(process.env.PERF_MESSAGES ?? 100_000);
const CONVERSATIONS = Number(process.env.PERF_CONVERSATIONS ?? 500);
const DAYS = 180;

const url = process.env.DATABASE_URL ?? '';
if (/zenautomations|prod/i.test(url)) throw new Error('Refusing to seed what looks like production.');

const prisma = new PrismaClient();

async function main() {
  const t0 = Date.now();
  await prisma.user.deleteMany({ where: { email: PERF_EMAIL } }); // cascades to all tenant rows
  const now = new Date();
  const user = await prisma.user.create({
    data: {
      email: PERF_EMAIL,
      name: 'Perf Tenant',
      passwordHash: await hash(PERF_PASSWORD, { memoryCost: 19456, timeCost: 2, parallelism: 1 }),
      emailVerifiedAt: now,
      approvedAt: now,
      plan: 'GROWTH',
      currentPeriodEnd: new Date(now.getTime() + 30 * 86_400_000),
      agent: { create: { name: 'Perf Assistant', businessName: 'Perf Sweets', customized: true } },
    },
  });
  const channel = await prisma.channel.create({
    data: {
      userId: user.id,
      type: 'TELEGRAM',
      name: 'Perf bot',
      status: 'CONNECTED',
      webhookSecret: 'perf-webhook-secret',
      externalId: 'perf_bot',
      aiEnabled: true,
    },
  });
  const u = user.id;
  const ch = channel.id;

  await prisma.$transaction(
    async (tx) => {
      await tx.$executeRawUnsafe(`SELECT setseed(0.42)`);
      await tx.$executeRaw`
        INSERT INTO "Contact" (id, "userId", "channelType", "externalId", name, phone, "messageCount",
                               "firstSeenAt", "lastSeenAt", "updatedAt", profile, summary, tags)
        SELECT 'perf_ct_' || n, ${u}, 'TELEGRAM', (900000000 + n)::text, 'Customer ' || n, '9198' || lpad(n::text, 8, '0'),
               0, now() - (${DAYS} * interval '1 day'), now(), now(),
               jsonb_build_object('city', 'Pune', 'likes', 'kaju katli', 'notes', repeat('x', 400)),
               'Regular customer number ' || n, ARRAY['perf']
        FROM generate_series(1, ${CONVERSATIONS}) n`;
      await tx.$executeRaw`
        INSERT INTO "Conversation" (id, "userId", "channelId", "contactId", "createdAt", "lastMessageAt", "messageCount")
        SELECT 'perf_cv_' || n, ${u}, ${ch}, 'perf_ct_' || n, now() - (${DAYS} * interval '1 day'), now(), 0
        FROM generate_series(1, ${CONVERSATIONS}) n`;
      // r = n % 100: 0–47 customer, 48–92 AI reply, 93–97 owner reply, 98–99 memory upkeep (system)
      await tx.$executeRaw`
        INSERT INTO "Message" (id, "userId", "conversationId", direction, role, content, status,
                               "tokensIn", "tokensOut", "createdAt", "processedAt")
        SELECT 'perf_m_' || n, ${u}, 'perf_cv_' || (1 + n % ${CONVERSATIONS}),
               (CASE WHEN n % 100 < 48 THEN 'IN' ELSE 'OUT' END)::"Direction",
               (CASE WHEN n % 100 < 48 THEN 'USER' WHEN n % 100 < 93 THEN 'ASSISTANT'
                     WHEN n % 100 < 98 THEN 'OWNER' ELSE 'SYSTEM' END)::"MessageRole",
               CASE WHEN n % 100 < 48 THEN 'Do you deliver to Kothrud? Order ' || n
                    WHEN n % 100 < 93 THEN 'Yes, we deliver to Kothrud between 10am and 8pm. Reply ' || n
                    WHEN n % 100 < 98 THEN 'Owner here, your order is on the way. ' || n
                    ELSE '[memory] updated customer profile' END,
               (CASE WHEN n % 100 < 48 THEN 'REPLIED' ELSE 'SENT' END)::"MessageStatus",
               CASE WHEN n % 100 BETWEEN 48 AND 92 THEN 300 WHEN n % 100 >= 98 THEN 200 ELSE 0 END,
               CASE WHEN n % 100 BETWEEN 48 AND 92 THEN 60 WHEN n % 100 >= 98 THEN 40 ELSE 0 END,
               ts, ts
        FROM (SELECT n, now() - (random() * (${DAYS} * interval '1 day')) AS ts
              FROM generate_series(1, ${MESSAGES}) n) s`;
      // conversations and contacts as the app would have left them
      await tx.$executeRaw`
        UPDATE "Conversation" c SET "lastMessageAt" = l."createdAt", "lastMessage" = left(l.content, 200),
               "messageCount" = l.cnt
        FROM (SELECT DISTINCT ON ("conversationId") "conversationId", "createdAt", content,
                     count(*) OVER (PARTITION BY "conversationId") AS cnt
              FROM "Message" WHERE "userId" = ${u}
              ORDER BY "conversationId", "createdAt" DESC) l
        WHERE c.id = l."conversationId"`;
      await tx.$executeRaw`
        UPDATE "Contact" ct SET "messageCount" = c."messageCount", "lastSeenAt" = c."lastMessageAt"
        FROM "Conversation" c WHERE c."contactId" = ct.id AND c."userId" = ${u}`;
      // a few running flows, so the inbox's "flow active" lookup has something to find
      await tx.$executeRaw`
        INSERT INTO "Flow" (id, "userId", name, status, "triggerConfig", draft, "updatedAt")
        VALUES ('perf_flow', ${u}, 'Perf flow', 'PUBLISHED', '{}'::jsonb, '{}'::jsonb, now())`;
      await tx.$executeRaw`
        INSERT INTO "FlowRun" (id, "userId", "flowId", "flowVersion", graph, "conversationId", "contactId", "channelId", status)
        SELECT 'perf_run_' || n, ${u}, 'perf_flow', 1, '{}'::jsonb, 'perf_cv_' || n, 'perf_ct_' || n, ${ch}, 'ACTIVE'
        FROM generate_series(1, ${CONVERSATIONS}, 25) n`;
    },
    { timeout: 600_000 },
  );
  await prisma.$executeRawUnsafe(`ANALYZE`);
  const count = await prisma.message.count({ where: { userId: u } });
  console.log(
    `seeded ${PERF_EMAIL}: ${count} messages, ${CONVERSATIONS} conversations in ${((Date.now() - t0) / 1000).toFixed(1)} s`,
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
