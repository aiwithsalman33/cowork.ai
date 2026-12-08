import { describe, expect, it } from 'vitest';
import { clearAdminOverviewCache } from '../src/routes/admin/index.js';
import { isPlanActive } from '../src/services/plan.js';
import { call, cookiesFrom, getApp, prisma, randomIp, signup, type Session } from './helpers.js';

/** B5 (docs/OPTIMIZATION.md): admin overview: one query for active agents, Message totals cached 60 s. */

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

type Kpis = { activeAgents: number; messages7d: number; errorRate: number; tokens30d: number };
const overview = async (admin: Session) => {
  const res = await call(admin, 'GET', '/api/admin/overview');
  expect(res.statusCode, res.body).toBe(200);
  return res.json() as { kpis: Kpis; series: { day: string; inbound: number; tokens: number }[] };
};

/** activeAgents exactly as main computed it: distinct users of connected channels, then their plans. */
async function legacyActiveAgents() {
  const rows = await prisma.channel.findMany({
    where: { status: 'CONNECTED' },
    select: { userId: true },
    distinct: ['userId'],
  });
  const users = await prisma.user.findMany({ where: { id: { in: rows.map((r) => r.userId) } } });
  return users.filter((u) => isPlanActive(u)).length;
}

async function channel(userId: string, status: 'CONNECTED' | 'DISCONNECTED', name = '@c') {
  return prisma.channel.create({
    data: { userId, type: 'TELEGRAM', name, status, webhookSecret: `s-${Math.random()}` },
  });
}

describe('admin overview (B5)', () => {
  it('counts active agents like before: once per user, connected channels only, active plans only', async () => {
    const admin = await adminSession();
    const before = (await overview(admin)).kpis.activeAgents;

    const twoChannels = await signup();
    await prisma.user.update({
      where: { id: twoChannels.userId },
      data: { trialEndsAt: new Date(Date.now() + 86_400_000) },
    });
    await channel(twoChannels.userId, 'CONNECTED', '@a');
    await channel(twoChannels.userId, 'CONNECTED', '@b');
    const disconnected = await signup();
    await channel(disconnected.userId, 'DISCONNECTED');
    const expired = await signup();
    await prisma.user.update({
      where: { id: expired.userId },
      data: { trialEndsAt: new Date(Date.now() - 1000) },
    });
    await channel(expired.userId, 'CONNECTED');

    const after = (await overview(admin)).kpis.activeAgents;
    expect(after).toBe(before + 1);
    expect(after).toBe(await legacyActiveAgents());
  });

  it('caches the Message totals for 60 s and leaves the live counters live', async () => {
    const admin = await adminSession();
    const s = await signup();
    const ch = await channel(s.userId, 'CONNECTED');
    const contact = await prisma.contact.create({
      data: { userId: s.userId, channelType: 'TELEGRAM', externalId: `b5-${Date.now()}` },
    });
    const convo = await prisma.conversation.create({
      data: { userId: s.userId, channelId: ch.id, contactId: contact.id },
    });
    clearAdminOverviewCache();
    const first = await overview(admin);
    await prisma.message.create({
      data: {
        userId: s.userId,
        conversationId: convo.id,
        direction: 'IN',
        role: 'USER',
        content: 'hi',
        tokensIn: 5,
      },
    });
    const cached = await overview(admin);
    expect(cached.kpis.messages7d).toBe(first.kpis.messages7d);
    expect(cached.series).toEqual(first.series);

    clearAdminOverviewCache();
    const fresh = await overview(admin);
    expect(fresh.kpis.messages7d).toBe(first.kpis.messages7d + 1);
    expect(fresh.kpis.tokens30d).toBe(first.kpis.tokens30d + 5);
  });
});
