import { describe, expect, it } from 'vitest';
import { Prisma } from '@prisma/client';
import { contactGate } from '../src/services/contact-limits.js';
import { aiRepliesSince, messagesThisMonth } from '../src/services/plan.js';
import { plan } from '../src/services/plans.js';
import { prisma, signup } from './helpers.js';

/** B3: contactGate counts by the customer's conversation ids instead of a join; same numbers. */
describe('per-customer reply limit after the B3 rewrite', () => {
  it("counts the customer's AI replies across all their conversations, and nobody else's", async () => {
    const s = await signup();
    const mk = (name: string) =>
      prisma.channel.create({
        data: { userId: s.userId, type: 'TELEGRAM', name, status: 'CONNECTED', webhookSecret: name },
      });
    const [a, b] = [await mk('@a'), await mk('@b')];
    const contact = await prisma.contact.create({
      data: { userId: s.userId, channelType: 'TELEGRAM', externalId: 'b3-customer' },
    });
    const other = await prisma.contact.create({
      data: { userId: s.userId, channelType: 'TELEGRAM', externalId: 'b3-other' },
    });
    const convo = (channelId: string, contactId: string) =>
      prisma.conversation.create({ data: { userId: s.userId, channelId, contactId } });
    const [c1, c2, c3] = [
      await convo(a.id, contact.id),
      await convo(b.id, contact.id),
      await convo(a.id, other.id),
    ];
    const perHour = plan('TRIAL').limits.contactRepliesPerHour;
    const reply = (conversationId: string, role: 'ASSISTANT' | 'OWNER' = 'ASSISTANT', ago = 0) => ({
      userId: s.userId,
      conversationId,
      direction: 'OUT' as const,
      role,
      content: 'r',
      createdAt: new Date(Date.now() - ago),
    });
    // one under the hourly limit, split over the customer's two conversations
    await prisma.message.createMany({
      data: [
        ...Array.from({ length: perHour - 1 }, (_, i) => reply(i % 2 ? c1.id : c2.id)),
        reply(c3.id), // another customer
        reply(c1.id, 'OWNER'), // owner replies do not count
        reply(c2.id, 'ASSISTANT', 2 * 86_400_000), // older than a day
      ],
    });
    expect(await contactGate(s.userId, 'TRIAL', contact)).toEqual({ ok: true });
    await prisma.message.create({ data: reply(c2.id) });
    expect(await contactGate(s.userId, 'TRIAL', contact)).toEqual({ ok: false, reason: 'contact_limit' });
    expect(await contactGate(s.userId, 'TRIAL', other)).toEqual({ ok: true });
    // the monthly quota counts every AI reply of the tenant this month
    const monthStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1));
    expect(await messagesThisMonth(s.userId)).toBe(
      await prisma.message.count({
        where: { userId: s.userId, direction: 'OUT', role: 'ASSISTANT', createdAt: { gte: monthStart } },
      }),
    );
  });

  it('the quota count can use the partial index (enum literals, not casts)', async () => {
    const s = await signup();
    // tiny test tables would always seq-scan; turn that off to see which index the planner can match
    const plan = await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('SET LOCAL enable_seqscan = off');
      await tx.$executeRawUnsafe('SET LOCAL enable_bitmapscan = off');
      return tx.$queryRaw<{ 'QUERY PLAN': string }[]>(
        Prisma.sql`EXPLAIN ${aiRepliesSince(s.userId, new Date(Date.now() - 86_400_000))}`,
      );
    });
    expect(plan.map((r) => r['QUERY PLAN']).join('\n')).toContain('Message_ai_replies_idx');
  });
});
