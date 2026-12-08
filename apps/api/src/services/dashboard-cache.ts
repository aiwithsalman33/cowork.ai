import type { User } from '@prisma/client';
import type { DashboardDTO } from '@cowork/shared';

/**
 * Each tenant's dashboard payload, kept in memory for up to 60 s (docs/OPTIMIZATION.md B2).
 * The API runs as a single replica, so a process-local map is enough.
 *
 * An entry is only served while all of these hold:
 *  - it is younger than 60 s and the user's trial / paid period has not ended since it was made;
 *  - the User row is unchanged: the key includes `updatedAt`, so any plan, status, approval, trial
 *    or period change (admin, billing, coupons) makes the next request miss;
 *  - the tenant changed nothing since: every successful write request drops it (app.ts);
 *  - no channel changed status in the background (WhatsApp QR, webhooks): those drop it too.
 * Editing plan limits clears the whole cache (services/plans.ts).
 */
const TTL_MS = 60_000;
const MAX_ENTRIES = 1000;

type Entry = { version: number; expires: number; value: DashboardDTO };
const entries = new Map<string, Entry>();

type CacheUser = Pick<User, 'id' | 'updatedAt' | 'trialEndsAt' | 'currentPeriodEnd'>;

export function getCachedDashboard(user: CacheUser, now = Date.now()): DashboardDTO | undefined {
  const e = entries.get(user.id);
  if (!e) return undefined;
  if (e.version !== user.updatedAt.getTime() || e.expires <= now) {
    entries.delete(user.id);
    return undefined;
  }
  return e.value;
}

export function setCachedDashboard(user: CacheUser, value: DashboardDTO, now = Date.now()) {
  // never serve a payload across the moment the plan stops (or starts) being active
  const boundaries = [user.trialEndsAt, user.currentPeriodEnd]
    .map((d) => d?.getTime() ?? 0)
    .filter((t) => t > now);
  const expires = Math.min(now + TTL_MS, ...boundaries);
  entries.delete(user.id);
  entries.set(user.id, { version: user.updatedAt.getTime(), expires, value });
  if (entries.size > MAX_ENTRIES) entries.delete(entries.keys().next().value!);
}

export function invalidateDashboard(userId: string) {
  entries.delete(userId);
}

export function clearDashboardCache() {
  entries.clear();
}
