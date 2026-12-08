import { describe, expect, it } from 'vitest';
import { Prisma } from '@prisma/client';
import { IMPACT, PLANS, planToJSON } from '@cowork/shared';
import { tenantDb } from '../src/db/tenant.js';
import { monthStart } from '../src/services/plan.js';
import { plan } from '../src/services/plans.js';
import { clearDashboardCache, invalidateDashboard } from '../src/services/dashboard-cache.js';
import { call, cookiesFrom, getApp, prisma, randomIp, signup, type Session } from './helpers.js';

/**
 * B2 (docs/OPTIMIZATION.md): the dashboard's Message numbers come from one SQL pass and the
 * payload is cached for 60 s. The numbers must be exactly what the old queries returned.
 */

const DAY = 86_400_000;

/** A tenant with every kind of message, spread over today, this month, last month and older. */
async function seeded() {
  const s = await signup();
  await prisma.user.update({
    where: { id: s.userId },
    data: { approvedAt: new Date(), trialEndsAt: new Date(Date.now() + DAY) },
  });
  const channel = await prisma.channel.create({
    data: { userId: s.userId, type: 'TELEGRAM', name: '@b2', status: 'CONNECTED', webhookSecret: 'x' },
  });
  const kinds = [
    { direction: 'IN', role: 'USER', tokensIn: 0, tokensOut: 0 },
    { direction: 'OUT', role: 'ASSISTANT', tokensIn: 310, tokensOut: 45 },
    { direction: 'OUT', role: 'OWNER', tokensIn: 0, tokensOut: 0 },
    { direction: 'OUT', role: 'SYSTEM', tokensIn: 120, tokensOut: 30 }, // memory upkeep / flows
    { direction: 'IN', role: 'OWNER', tokensIn: 0, tokensOut: 0 }, // Boss Mode
  ] as const;
  const ages = [0, 60_000, 3_600_000, 0.6 * DAY, 2 * DAY, 9 * DAY, 20 * DAY, 29.5 * DAY, 31 * DAY, 75 * DAY];
  const now = Date.now();
  for (let c = 0; c < 4; c++) {
    const contact = await prisma.contact.create({
      data: {
        userId: s.userId,
        channelType: 'TELEGRAM',
        externalId: `b2-${c}`,
        firstSeenAt: new Date(now - ages[c * 2]!),
      },
    });
    const convo = await prisma.conversation.create({
      data: {
        userId: s.userId,
        channelId: channel.id,
        contactId: contact.id,
        createdAt: new Date(now - ages[c * 2 + 1]!),
        lastMessageAt: new Date(now - ages[c]!),
      },
    });
    await prisma.message.createMany({
      data: ages.flatMap((age, i) =>
        kinds.map((k, j) => ({
          userId: s.userId,
          conversationId: convo.id,
          ...k,
          content: `m${c}-${i}-${j}`,
          createdAt: new Date(now - age - (c * 7 + j) * 1000),
        })),
      ),
    });
  }
  // another tenant's messages must not leak into the numbers
  const other = await signup();
  const och = await prisma.channel.create({
    data: { userId: other.userId, type: 'TELEGRAM', name: '@o', status: 'CONNECTED', webhookSecret: 'y' },
  });
  const oct = await prisma.contact.create({
    data: { userId: other.userId, channelType: 'TELEGRAM', externalId: 'o' },
  });
  const ocv = await prisma.conversation.create({
    data: { userId: other.userId, channelId: och.id, contactId: oct.id },
  });
  await prisma.message.create({
    data: {
      userId: other.userId,
      conversationId: ocv.id,
      direction: 'OUT',
      role: 'ASSISTANT',
      content: 'x',
      tokensIn: 999,
    },
  });
  return s;
}

/** The dashboard's Message numbers exactly as main computed them (before the SQL rewrite). */
async function legacyNumbers(userId: string) {
  const db = tenantDb(userId);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const [totalMessages, userMessages, botReplies, messagesToday, tokens, monthUsed] = await Promise.all([
    db.message.count({ where: { role: { not: 'SYSTEM' } } }),
    db.message.count({ where: { direction: 'IN' } }),
    db.message.count({ where: { direction: 'OUT', role: 'ASSISTANT' } }),
    db.message.count({ where: { createdAt: { gte: today }, role: { not: 'SYSTEM' } } }),
    db.message.aggregate({ _sum: { tokensIn: true, tokensOut: true } }),
    prisma.message.count({
      where: { userId, direction: 'OUT', role: 'ASSISTANT', createdAt: { gte: monthStart() } },
    }),
  ]);
  const daily = async (extra: Prisma.Sql) => {
    const rows = await prisma.$queryRaw<{ day: Date; n: number }[]>(Prisma.sql`
      SELECT date_trunc('day', "createdAt") AS day, count(*)::int AS n
      FROM "Message"
      WHERE "userId" = ${userId} AND "createdAt" >= now() - interval '30 days' ${extra}
      GROUP BY 1`);
    return new Map(rows.map((r) => [r.day.toISOString().slice(0, 10), r.n]));
  };
  const [inM, outM, ai] = await Promise.all([
    daily(Prisma.sql`AND "direction" = 'IN'`),
    daily(Prisma.sql`AND "direction" = 'OUT'`),
    daily(Prisma.sql`AND "direction" = 'OUT' AND "role" = 'ASSISTANT'`),
  ]);
  const minutesSaved = botReplies * IMPACT.minutesSavedPerReply;
  return {
    stats: {
      totalMessages,
      userMessages,
      botReplies,
      messagesToday,
      replyRate: userMessages === 0 ? 0 : Math.min(100, Math.round((botReplies / userMessages) * 100)),
    },
    impact: {
      messagesHandled: botReplies,
      minutesSaved,
      moneySavedInr: Math.round((minutesSaved / 60) * IMPACT.hourlyCostInr),
      tokensUsed: (tokens._sum.tokensIn ?? 0) + (tokens._sum.tokensOut ?? 0),
    },
    monthUsed,
    series: { inM, outM, ai },
  };
}

type Dash = {
  impact: Record<string, unknown>;
  stats: Record<string, number> & { botReplies: number };
  usage: { messagesThisMonth: number; messageLimit: number };
  series: { date: string; messagesIn: number; messagesOut: number; aiReplies: number }[];
  checklist: Record<string, boolean>;
  agent: { planActive: boolean };
};

async function dashboard(s: Session) {
  const res = await call(s, 'GET', '/api/dashboard');
  expect(res.statusCode, res.body).toBe(200);
  return res.json() as Dash;
}

async function adminSession(): Promise<Session> {
  const s = await signup();
  await prisma.user.update({ where: { id: s.userId }, data: { role: 'ADMIN' } });
  const res = await (
    await getApp()
  ).inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { email: s.email, password: 'password123' },
    remoteAddress: randomIp(),
  });
  const cookies = cookiesFrom(res);
  return { ...s, cookies, csrf: cookies.pa_csrf! };
}

async function addAiReply(userId: string) {
  const convo = await prisma.conversation.findFirstOrThrow({ where: { userId } });
  await prisma.message.create({
    data: { userId, conversationId: convo.id, direction: 'OUT', role: 'ASSISTANT', content: 'new' },
  });
}

describe('dashboard numbers after the SQL rewrite (B2)', () => {
  it('are identical to the old queries on the same seed', async () => {
    const s = await seeded();
    clearDashboardCache();
    const d = await dashboard(s);
    const old = await legacyNumbers(s.userId);

    expect(d.stats).toMatchObject(old.stats);
    expect(d.impact).toMatchObject(old.impact);
    expect(d.usage.messagesThisMonth).toBe(old.monthUsed);
    expect(d.series).toHaveLength(30);
    for (const day of d.series) {
      expect([day.date, day.messagesIn, day.messagesOut, day.aiReplies]).toEqual([
        day.date,
        old.series.inM.get(day.date) ?? 0,
        old.series.outM.get(day.date) ?? 0,
        old.series.ai.get(day.date) ?? 0,
      ]);
    }
    // the seed really exercises every filter
    expect(old.stats.totalMessages).toBeGreaterThan(old.stats.userMessages);
    expect(old.stats.messagesToday).toBeGreaterThan(0);
    expect(old.impact.tokensUsed).toBeGreaterThan(0);
    expect(d.series.some((x) => x.messagesOut > x.aiReplies)).toBe(true);
  });

  it('an empty tenant gets zeros, as before', async () => {
    const s = await signup();
    await prisma.user.update({ where: { id: s.userId }, data: { approvedAt: new Date() } });
    const d = await dashboard(s);
    expect(d.stats).toMatchObject({
      totalMessages: 0,
      userMessages: 0,
      botReplies: 0,
      messagesToday: 0,
      replyRate: 0,
    });
    expect(d.impact).toMatchObject({ tokensUsed: 0, messagesHandled: 0 });
    expect(d.usage.messagesThisMonth).toBe(0);
  });
});

describe('dashboard cache (B2)', () => {
  it('serves the same payload for 60 s instead of re-running the queries', async () => {
    const s = await seeded();
    clearDashboardCache();
    const first = await dashboard(s);
    await addAiReply(s.userId); // e.g. a reply sent by the queue worker
    expect((await dashboard(s)).stats.botReplies).toBe(first.stats.botReplies);
    invalidateDashboard(s.userId);
    expect((await dashboard(s)).stats.botReplies).toBe(first.stats.botReplies + 1);
  });

  it('is invalidated when an admin changes the plan', async () => {
    const s = await seeded();
    const admin = await adminSession();
    const before = await dashboard(s);
    expect(before.usage.messageLimit).toBe(plan('TRIAL').limits.messagesPerMonth);
    await addAiReply(s.userId);
    const res = await call(admin, 'PATCH', `/api/admin/users/${s.userId}`, { plan: 'GROWTH' });
    expect(res.statusCode, res.body).toBe(200);
    const after = await dashboard(s);
    expect(after.usage.messageLimit).toBe(plan('GROWTH').limits.messagesPerMonth);
    expect(after.usage.messageLimit).not.toBe(before.usage.messageLimit);
    expect(after.stats.botReplies).toBe(before.stats.botReplies + 1); // fresh numbers too
  });

  it('is invalidated when the plan stops being active, and when plan limits are edited', async () => {
    const s = await seeded();
    const admin = await adminSession();
    expect((await dashboard(s)).agent.planActive).toBe(true);
    // a payment / trial change written straight to the user row (billing, coupons, scripts)
    await prisma.user.update({ where: { id: s.userId }, data: { trialEndsAt: new Date(Date.now() - 1000) } });
    expect((await dashboard(s)).agent.planActive).toBe(false);

    const limit = (await dashboard(s)).usage.messageLimit;
    const trial = planToJSON(PLANS.TRIAL);
    const res = await call(admin, 'PUT', '/api/admin/plans/TRIAL', {
      ...trial,
      dodoProductId: '',
      limits: { ...trial.limits, messagesPerMonth: limit + 7 },
    });
    expect(res.statusCode, res.body).toBe(200);
    expect((await dashboard(s)).usage.messageLimit).toBe(limit + 7);
    await call(admin, 'DELETE', '/api/admin/plans/TRIAL'); // back to the defaults for other tests
  });

  it("is invalidated by the tenant's own changes (onboarding checklist stays live)", async () => {
    const s = await seeded();
    expect((await dashboard(s)).checklist.knowledge).toBe(false);
    const res = await call(s, 'PUT', '/api/agent/knowledge', { businessDetails: 'Open 9 to 9, Baner, Pune' });
    expect(res.statusCode, res.body).toBe(200);
    expect((await dashboard(s)).checklist.knowledge).toBe(true);
  });
});
