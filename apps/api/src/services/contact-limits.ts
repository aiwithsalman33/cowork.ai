/**
 * Per-customer reply limits (audit H2): one anonymous customer cannot burn the tenant's AI budget.
 */
import { Prisma, type Contact, type Plan } from '@prisma/client';
import { prisma } from '../db/client.js';
import { logEvent } from './audit.js';
import { plan } from './plans.js';

export type ContactGate = { ok: true } | { ok: false; reason: 'contact_blocked' | 'contact_limit' };

export async function contactGate(userId: string, planId: Plan, contact: Contact): Promise<ContactGate> {
  if (contact.blockedAt) return { ok: false, reason: 'contact_blocked' };
  const { contactRepliesPerHour, contactRepliesPerDay } = plan(planId).limits;
  // the customer's conversations first (one per channel), then plain counts on Message that can use
  // the AI-replies index instead of a join through Conversation (B3)
  const conversationIds = (
    await prisma.conversation.findMany({ where: { userId, contactId: contact.id }, select: { id: true } })
  ).map((c) => c.id);
  if (!conversationIds.length) return { ok: true };
  // both windows in one pass; enum literals (not Prisma's casts) so the partial index applies
  const now = Date.now();
  const [counts] = await prisma.$queryRaw<{ hour: number; day: number }[]>(Prisma.sql`
    SELECT COUNT(*) FILTER (WHERE "createdAt" >= ${new Date(now - 3_600_000)})::int AS hour,
           COUNT(*)::int AS day
    FROM "Message"
    WHERE "userId" = ${userId} AND direction = 'OUT' AND role = 'ASSISTANT'
      AND "conversationId" = ANY(${conversationIds}) AND "createdAt" >= ${new Date(now - 86_400_000)}`);
  const hour = counts?.hour ?? 0;
  const day = counts?.day ?? 0;
  if (hour < contactRepliesPerHour && day < contactRepliesPerDay) return { ok: true };

  // one warning per customer per day in the owner's log
  const warned = await prisma.eventLog.count({
    where: {
      userId,
      type: 'reply.contact_limit',
      createdAt: { gte: new Date(Date.now() - 86_400_000) },
      meta: { path: ['contactId'], equals: contact.id },
    },
  });
  if (!warned)
    await logEvent(
      userId,
      'WARN',
      'reply.contact_limit',
      `${contact.name ?? contact.externalId} reached the reply limit (${contactRepliesPerHour}/hour, ${contactRepliesPerDay}/day). Replies paused for them.`,
      { contactId: contact.id },
    );
  return { ok: false, reason: 'contact_limit' };
}
