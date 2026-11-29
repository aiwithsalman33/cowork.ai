import { prisma } from '../db/client.js';
import { logger } from '../lib/logger.js';
import { logEvent } from './audit.js';

/** Logs a one-time "trial expired" event so owners see why replies stopped. */
export async function markExpiredTrials(now = new Date()) {
  const expired = await prisma.user.findMany({
    where: { plan: 'TRIAL', trialEndsAt: { lte: now, gte: new Date(now.getTime() - 10 * 60_000) } },
    select: { id: true },
  });
  for (const u of expired) {
    const already = await prisma.eventLog.findFirst({ where: { userId: u.id, type: 'trial.expired' } });
    if (!already) {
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
