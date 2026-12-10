/**
 * Daily cleanup of rows that only grow: expired sign-in / email tokens, and old high-volume logs
 * (activity log, AI usage records, flow step events). Keeps the database, and its backups, small on
 * a server with little disk. Conversations, messages, contacts, leads and payments are never touched.
 * Retention is set with RETENTION_*_DAYS (0 = keep forever). Runs from the minute tick, once a day.
 */
import { Prisma } from '@prisma/client';
import { env } from '../config.js';
import { prisma } from '../db/client.js';
import { logger } from '../lib/logger.js';

const DAY_MS = 86_400_000;
/** small batches keep each delete short, so replies are never stuck behind a long lock */
const BATCH = 5000;
const MAX_BATCHES = 200;
let lastSweep = 0;

type Table = 'EventLog' | 'UsageEvent' | 'FlowRunEvent' | 'RefreshToken' | 'EmailToken';

async function deleteOlderThan(table: Table, column: 'createdAt' | 'expiresAt', cutoff: Date) {
  let total = 0;
  for (let i = 0; i < MAX_BATCHES; i++) {
    const n = await prisma.$executeRaw(Prisma.sql`
      DELETE FROM ${Prisma.raw(`"${table}"`)} WHERE "id" IN (
        SELECT "id" FROM ${Prisma.raw(`"${table}"`)}
        WHERE ${Prisma.raw(`"${column}"`)} < ${cutoff} LIMIT ${BATCH})`);
    total += n;
    if (n < BATCH) break;
  }
  return total;
}

const daysAgo = (now: Date, days: number) => new Date(now.getTime() - days * DAY_MS);

export async function sweepOldRows(now = new Date(), force = false) {
  if (!force && now.getTime() - lastSweep < DAY_MS) return null;
  lastSweep = now.getTime();
  const deleted: Partial<Record<Table, number>> = {};
  try {
    // a day of grace after expiry; an expired token is refused whether or not its row exists
    deleted.RefreshToken = await deleteOlderThan('RefreshToken', 'expiresAt', daysAgo(now, 1));
    deleted.EmailToken = await deleteOlderThan('EmailToken', 'expiresAt', daysAgo(now, 1));
    if (env.RETENTION_EVENT_LOG_DAYS > 0)
      deleted.EventLog = await deleteOlderThan(
        'EventLog',
        'createdAt',
        daysAgo(now, env.RETENTION_EVENT_LOG_DAYS),
      );
    if (env.RETENTION_USAGE_DAYS > 0)
      deleted.UsageEvent = await deleteOlderThan(
        'UsageEvent',
        'createdAt',
        daysAgo(now, env.RETENTION_USAGE_DAYS),
      );
    if (env.RETENTION_FLOW_EVENT_DAYS > 0)
      deleted.FlowRunEvent = await deleteOlderThan(
        'FlowRunEvent',
        'createdAt',
        daysAgo(now, env.RETENTION_FLOW_EVENT_DAYS),
      );
  } catch (err) {
    // never break the minute tick; try again tomorrow
    logger.warn({ err: (err as Error).message, deleted }, 'retention sweep failed');
    return deleted;
  }
  if (Object.values(deleted).some((n) => n)) logger.info({ deleted }, 'retention sweep');
  return deleted;
}
