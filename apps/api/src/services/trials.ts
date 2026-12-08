import { prisma } from '../db/client.js';
import { logger } from '../lib/logger.js';
import { logEvent } from './audit.js';

/** Logs a one-time "trial expired" event so owners see why replies stopped. */
export async function markExpiredTrials(now = new Date()) {
  const expired = await prisma.user.findMany({
    where: { plan: 'TRIAL', trialEndsAt: { lte: now, gte: new Date(now.getTime() - 10 * 60_000) } },
    select: { id: true },
  });
  if (!expired.length) return;
  // one lookup for all of them instead of one per user (B9)
  const logged = await prisma.eventLog.findMany({
    where: { userId: { in: expired.map((u) => u.id) }, type: 'trial.expired' },
    select: { userId: true },
  });
  const already = new Set(logged.map((e) => e.userId));
  for (const u of expired) {
    if (!already.has(u.id)) {
      await logEvent(
        u.id,
        'WARN',
        'trial.expired',
        'Your free trial ended. The agent has stopped replying — upgrade to resume.',
      );
      logger.info({ userId: u.id }, 'trial expired');
    }
  }
}
