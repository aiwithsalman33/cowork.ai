import { PgBoss } from 'pg-boss';
import { env } from '../config.js';
import { logger } from '../lib/logger.js';
import { captureError } from '../lib/sentry.js';

export const QUEUES = {
  inbound: 'inbound-message',
  summarize: 'summarize-conversation',
  tick: 'minute-tick',
  knowledge: 'knowledge-ingest',
  products: 'product-sync',
  billing: 'billing-event',
} as const;

type Handlers = {
  inbound: (messageId: string, attempt: number) => Promise<void>;
  summarize: (conversationId: string) => Promise<void>;
  tick: () => Promise<void>;
  knowledge: (documentId: string, tempPath: string, kind: string) => Promise<void>;
  products: (sourceId: string) => Promise<void>;
  billing: (eventId: string) => Promise<unknown>;
};

let boss: PgBoss | null = null;
let handlers: Handlers | null = null;

/** pg doesn't understand Prisma's ?schema= parameter. */
function pgConnectionString(url: string) {
  const u = new URL(url);
  u.searchParams.delete('schema');
  return u.toString();
}

export function registerHandlers(h: Handlers) {
  handlers = h;
}

export async function startQueue(withWorkers: boolean) {
  if (!env.QUEUE_ENABLED) return;
  boss = new PgBoss({
    connectionString: pgConnectionString(env.DATABASE_URL),
    schema: 'pgboss',
    application_name: 'cowork-api',
  });
  boss.on('error', (err) => {
    logger.error({ err }, 'pg-boss error');
    captureError(err, { feature: 'queue' });
  });
  await boss.start();
  await boss.createQueue(QUEUES.inbound, {
    retryLimit: 4,
    retryDelay: 5,
    retryBackoff: true,
    retryDelayMax: 300,
    expireInSeconds: 300,
  });
  await boss.createQueue(QUEUES.summarize, { retryLimit: 2, retryDelay: 30, expireInSeconds: 300 });
  await boss.createQueue(QUEUES.tick, { retryLimit: 0, expireInSeconds: 120 });
  await boss.createQueue(QUEUES.products, { retryLimit: 1, retryDelay: 60, expireInSeconds: 120 });
  await boss.createQueue(QUEUES.knowledge, { retryLimit: 2, retryDelay: 10, expireInSeconds: 120 });
  // payment webhooks: retried with backoff if Dodo's API is briefly unreachable (processing is idempotent)
  await boss.createQueue(QUEUES.billing, {
    retryLimit: 6,
    retryDelay: 15,
    retryBackoff: true,
    retryDelayMax: 1800,
    expireInSeconds: 120,
  });

  if (withWorkers && handlers) {
    const h = handlers;
    await boss.work<{ messageId: string }>(QUEUES.inbound, { localConcurrency: 8 }, async (jobs) => {
      for (const job of jobs) await h.inbound(job.data.messageId, job.retryCount);
    });
    await boss.work<{ conversationId: string }>(QUEUES.summarize, { localConcurrency: 2 }, async (jobs) => {
      for (const job of jobs) await h.summarize(job.data.conversationId);
    });
    await boss.work(QUEUES.tick, async () => {
      await h.tick();
    });
    await boss.schedule(QUEUES.tick, '* * * * *');
    await boss.work<{ eventId: string }>(QUEUES.billing, { localConcurrency: 2 }, async (jobs) => {
      for (const job of jobs) await h.billing(job.data.eventId);
    });
    await boss.work<{ sourceId: string }>(QUEUES.products, { localConcurrency: 1 }, async (jobs) => {
      for (const job of jobs) await h.products(job.data.sourceId);
    });
    // one document at a time: parsing is CPU/memory heavy on the single small API box
    await boss.work<{ documentId: string; tempPath: string; kind: string }>(
      QUEUES.knowledge,
      { localConcurrency: 1 },
      async (jobs) => {
        for (const job of jobs) await h.knowledge(job.data.documentId, job.data.tempPath, job.data.kind);
      },
    );
  }
  logger.info({ workers: withWorkers }, 'queue started');
}

export async function stopQueue() {
  if (!boss) return;
  await boss.stop({ graceful: true, timeout: 20_000 } as never);
  boss = null;
}

/**
 * Enqueue processing of an inbound message. The singletonKey makes duplicate enqueues of the same
 * message a no-op. Without a queue (tests / QUEUE_ENABLED=false) it runs inline.
 */
export async function enqueueInbound(messageId: string) {
  if (boss) {
    await boss.send(QUEUES.inbound, { messageId }, { singletonKey: messageId });
    return;
  }
  // inline: no retries available, so treat this as the final attempt
  if (handlers)
    await handlers
      .inbound(messageId, Number.MAX_SAFE_INTEGER)
      .catch((err) => logger.warn({ err }, 'inline inbound failed'));
}

export async function enqueueSummarize(conversationId: string) {
  if (boss) {
    await boss.send(
      QUEUES.summarize,
      { conversationId },
      { singletonKey: conversationId, singletonSeconds: 120 },
    );
    return;
  }
  if (handlers)
    await handlers.summarize(conversationId).catch((err) => logger.warn({ err }, 'inline summarize failed'));
}

/** Queue a knowledge document for parsing (inline without a queue, e.g. in tests). */
export async function enqueueKnowledge(documentId: string, tempPath: string, kind: string) {
  if (boss) {
    await boss.send(QUEUES.knowledge, { documentId, tempPath, kind }, { singletonKey: documentId });
    return;
  }
  if (handlers) await handlers.knowledge(documentId, tempPath, kind);
}

/** Queue a product catalogue sync (one pending sync per source; inline without a queue). */
export async function enqueueProductSync(sourceId: string) {
  if (boss) {
    await boss.send(QUEUES.products, { sourceId }, { singletonKey: sourceId });
    return;
  }
  if (handlers) await handlers.products(sourceId);
}

/**
 * Queue a recorded payment webhook event (one job per webhook-id). Without a queue (tests /
 * QUEUE_ENABLED=false) it runs inline and errors reach the caller, so the webhook can ask for a retry.
 */
export async function enqueueBilling(eventId: string) {
  if (boss) {
    await boss.send(QUEUES.billing, { eventId }, { singletonKey: eventId });
    return;
  }
  if (handlers) await handlers.billing(eventId);
}
