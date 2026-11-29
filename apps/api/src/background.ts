import type { FastifyBaseLogger } from 'fastify';
import { env } from './config.js';
import { prisma } from './db/client.js';
import { registerHandlers, startQueue, stopQueue } from './queue/index.js';
import { ingestInbound, processInbound } from './services/pipeline.js';
import { summarizeConversation } from './services/memory.js';
import { markExpiredTrials, runDueSchedules } from './services/schedules.js';
import { startPlanRefresh } from './services/plans.js';
import { ingestDocument, type DocKind } from './services/knowledge.js';
import { dueProductSources, syncProductSource } from './services/products.js';
import { enqueueProductSync } from './queue/index.js';
import { tickFlows } from './services/flows.js';
import { setWebhook } from './channels/telegram.js';
import { telegramToken } from './channels/index.js';
import { webhookUrlFor } from './services/dto.js';
import { bootSessions, setInboundHandler, stopAllSessions } from './channels/baileys.js';

let wired = false;

/** Connects queue jobs and WhatsApp socket events to the message pipeline (idempotent). */
export function wireHandlers() {
  if (wired) return;
  wired = true;
  registerHandlers({
    inbound: processInbound,
    summarize: summarizeConversation,
    tick: async () => {
      await runDueSchedules();
      await markExpiredTrials();
      for (const id of await dueProductSources()) await enqueueProductSync(id);
      await tickFlows();
    },
    products: syncProductSource,
    knowledge: (documentId, tempPath, kind) => ingestDocument(documentId, tempPath, kind as DocKind),
  });
  setInboundHandler(async (channelId, msg) => {
    const channel = await prisma.channel.findUnique({ where: { id: channelId } });
    if (channel) await ingestInbound(channel, msg);
  });
}

export async function startBackground(log: FastifyBaseLogger) {
  wireHandlers();
  await startPlanRefresh();
  await startQueue(env.WORKERS_ENABLED);
  if (env.BAILEYS_ENABLED) await bootSessions();
  if (env.WORKERS_ENABLED) void refreshTelegramWebhooks(log);
  log.info('background services started');
}

/** Re-registers Telegram webhooks so bots also receive button taps (callback_query). */
async function refreshTelegramWebhooks(log: FastifyBaseLogger) {
  const channels = await prisma.channel.findMany({ where: { type: 'TELEGRAM', status: 'CONNECTED' } });
  for (const c of channels) {
    const url = webhookUrlFor(c);
    if (!url) continue;
    await setWebhook(telegramToken(c), url, c.webhookSecret, false).catch((err: Error) =>
      log.warn({ channelId: c.id, err: err.message }, 'telegram webhook refresh failed'),
    );
  }
}

export async function stopBackground() {
  await stopQueue();
  await stopAllSessions();
}
