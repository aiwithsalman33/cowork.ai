import { describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { prisma, signup } from './helpers.js';
import { sweepOldRows } from '../src/services/retention.js';

const DAY = 86_400_000;

describe('retention sweep', () => {
  it('deletes old logs and expired tokens, keeps recent rows, live sessions and all messages', async () => {
    const s = await signup();
    const channel = await prisma.channel.create({
      data: {
        userId: s.userId,
        type: 'TELEGRAM',
        name: 'Bot',
        webhookSecret: randomBytes(8).toString('hex'),
      },
    });
    const contact = await prisma.contact.create({
      data: { userId: s.userId, channelType: 'TELEGRAM', externalId: 'r1' },
    });
    const convo = await prisma.conversation.create({
      data: { userId: s.userId, channelId: channel.id, contactId: contact.id },
    });
    const now = new Date();
    const old = new Date(now.getTime() - 200 * DAY);

    const oldLog = await prisma.eventLog.create({
      data: { userId: s.userId, type: 't', message: 'old', createdAt: old },
    });
    const newLog = await prisma.eventLog.create({ data: { userId: s.userId, type: 't', message: 'new' } });
    const oldUsage = await prisma.usageEvent.create({
      data: {
        userId: s.userId,
        feature: 'agent_reply',
        provider: 'openai',
        model: 'm',
        promptVersion: 'v',
        ok: true,
        createdAt: old,
      },
    });
    const expired = await prisma.refreshToken.create({
      data: {
        userId: s.userId,
        family: 'f',
        tokenHash: randomBytes(16).toString('hex'),
        expiresAt: new Date(now.getTime() - 3 * DAY),
      },
    });
    const oldMessage = await prisma.message.create({
      data: {
        userId: s.userId,
        conversationId: convo.id,
        direction: 'IN',
        role: 'USER',
        content: 'kept',
        createdAt: old,
      },
    });

    const deleted = await sweepOldRows(now, true);
    expect(deleted?.EventLog).toBeGreaterThanOrEqual(1);

    expect(await prisma.eventLog.findUnique({ where: { id: oldLog.id } })).toBeNull();
    expect(await prisma.eventLog.findUnique({ where: { id: newLog.id } })).not.toBeNull();
    expect(await prisma.usageEvent.findUnique({ where: { id: oldUsage.id } })).toBeNull();
    expect(await prisma.refreshToken.findUnique({ where: { id: expired.id } })).toBeNull();
    // conversations are never cleaned up
    expect(await prisma.message.findUnique({ where: { id: oldMessage.id } })).not.toBeNull();
    // the signed-in user's session (unexpired refresh token) stays
    expect(await prisma.refreshToken.count({ where: { userId: s.userId } })).toBeGreaterThan(0);
    // runs at most once a day unless forced
    expect(await sweepOldRows(new Date(now.getTime() + 60_000))).toBeNull();
  });
});
