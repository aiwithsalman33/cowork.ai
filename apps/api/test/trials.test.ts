import { describe, expect, it } from 'vitest';
import { markExpiredTrials } from '../src/services/trials.js';
import { prisma, signup } from './helpers.js';

/** B9 (docs/OPTIMIZATION.md): trial-expiry notices are looked up in one query, still logged once per user. */
describe('markExpiredTrials', () => {
  it('logs "trial expired" once for each user whose trial just ended', async () => {
    const now = new Date();
    const justEnded = new Date(now.getTime() - 60_000);
    const a = await signup();
    const b = await signup();
    const notYet = await signup();
    for (const s of [a, b])
      await prisma.user.update({ where: { id: s.userId }, data: { plan: 'TRIAL', trialEndsAt: justEnded } });
    await prisma.user.update({
      where: { id: notYet.userId },
      data: { plan: 'TRIAL', trialEndsAt: new Date(now.getTime() + 60_000) },
    });
    // b already got the notice on an earlier run
    await prisma.eventLog.create({
      data: { userId: b.userId, level: 'WARN', type: 'trial.expired', message: 'earlier' },
    });

    await markExpiredTrials(now);
    await markExpiredTrials(now); // the job runs again: nothing new
    const count = (userId: string) => prisma.eventLog.count({ where: { userId, type: 'trial.expired' } });
    expect(await count(a.userId)).toBe(1);
    expect(await count(b.userId)).toBe(1);
    expect(await count(notYet.userId)).toBe(0);
  });
});
