import {
  Prisma,
  type Channel,
  type Contact,
  type Conversation,
  type Flow,
  type FlowRun,
} from '@prisma/client';
import {
  escapeKind,
  initialState,
  matchesTrigger,
  step,
  type FallbackPolicy,
  type FlowAction,
  type FlowGraph,
  type RunState,
  type StepResult,
  type TriggerConfig,
  checkRunTimeout,
  resolveFallback,
  type FallbackConfig,
} from '@cowork/shared';
import { prisma } from '../db/client.js';
import { lastOut } from './conversations.js';
import { logger, scrubSecrets } from '../lib/logger.js';
import { interactiveText, sendInteractive, sendText } from '../channels/index.js';
import { logEvent } from './audit.js';
import { isFlagEnabled } from './flags.js';
import { AGENT_PAUSED, maintenanceOn } from './maintenance.js';
import { isPlanActive } from './plan.js';

/** A question left unanswered this long ends the run. */
export const QUESTION_TIMEOUT_MS = 24 * 3_600_000;
/** human handoff keeps the AI quiet on that conversation this long */
export const HANDOFF_PAUSE_MS = 24 * 3_600_000;

type Ctx = { channel: Channel; contact: Contact; conversation: Conversation };

const runState = (r: FlowRun): RunState => ({
  nodeKey: r.currentNodeKey,
  vars: (r.vars ?? {}) as Record<string, string>,
  repromptCount: r.repromptCount,
  resumeAt: r.resumeAt?.toISOString() ?? null,
  waiting: r.waiting,
});

/** Flows run when the flag is on, the plan is active and the platform is not in maintenance. */
export async function flowsAllowed(user: Parameters<typeof isPlanActive>[0] & { id: string }) {
  if (!(await isFlagEnabled('flows', user.id))) return false;
  if (await maintenanceOn(AGENT_PAUSED)) return false;
  return isPlanActive(user);
}

async function event(runId: string, userId: string, type: string, nodeKey: string | null, detail = '') {
  await prisma.flowRunEvent.create({ data: { runId, userId, type, nodeKey, detail: detail.slice(0, 500) } });
}

/* ---------------- sending ---------------- */

async function sendFlowMessage(ctx: Ctx, runId: string, text: string, send: () => Promise<string>) {
  const [out] = await prisma.$transaction([
    prisma.message.create({
      data: {
        userId: ctx.channel.userId,
        conversationId: ctx.conversation.id,
        direction: 'OUT',
        role: 'SYSTEM',
        content: text.slice(0, 4000),
        status: 'PROCESSING',
        flowRunId: runId,
      },
    }),
    lastOut(ctx.conversation.id),
  ]);
  try {
    const externalId = await send();
    await prisma.message.update({
      where: { id: out.id },
      data: { status: 'SENT', externalId, processedAt: new Date() },
    });
  } catch (err) {
    await prisma.message.update({
      where: { id: out.id },
      data: { status: 'FAILED', error: scrubSecrets((err as Error).message), processedAt: new Date() },
    });
    throw err;
  }
  await prisma.conversation.update({
    where: { id: ctx.conversation.id },
    data: { lastMessageAt: new Date(), lastMessage: text.slice(0, 200), messageCount: { increment: 1 } },
  });
}

async function perform(ctx: Ctx, runId: string, a: FlowAction) {
  const to = ctx.contact.externalId;
  switch (a.kind) {
    case 'text':
      if (a.text.trim()) await sendFlowMessage(ctx, runId, a.text, () => sendText(ctx.channel, to, a.text));
      return;
    case 'buttons':
    case 'list':
    case 'media':
      await sendFlowMessage(ctx, runId, interactiveText(a.kind === 'media' ? { ...a } : a), () =>
        sendInteractive(ctx.channel, to, a),
      );
      return;
    case 'tag': {
      const tags = new Set(ctx.contact.tags ?? []);
      if (a.mode === 'remove') {
        for (const t of [...tags]) if (t.toLowerCase() === a.tag.toLowerCase()) tags.delete(t);
      } else {
        tags.add(a.tag);
      }
      const next = [...tags].slice(0, 50);
      await prisma.contact.update({ where: { id: ctx.contact.id }, data: { tags: next } });
      ctx.contact.tags = next;
      return;
    }
    case 'save_lead':
      await prisma.lead.create({
        data: {
          userId: ctx.channel.userId,
          contactId: ctx.contact.id,
          name: (a.name || ctx.contact.name || 'Unknown').slice(0, 200),
          phone: (a.phone || ctx.contact.phone || null)?.slice(0, 40) ?? null,
          email: a.email?.slice(0, 200) ?? null,
          notes: a.notes.slice(0, 500) || null,
          interest: 'Flow',
        },
      });
      await logEvent(
        ctx.channel.userId,
        'INFO',
        'flow.lead',
        `Flow saved a lead for ${a.name || ctx.contact.name || to}`,
      );
      return;
  }
}

const isWindowError = (msg: string) => /131047|24.?hour|re-engagement/i.test(msg);

/** Sends a step's actions; a send failure ends the run as FAILED with a clear log. */
async function deliver(ctx: Ctx, run: FlowRun, res: StepResult): Promise<StepResult> {
  for (const a of res.actions) {
    try {
      await perform(ctx, run.id, a);
    } catch (err) {
      const msg = scrubSecrets((err as Error).message);
      const reason = isWindowError(msg) ? 'whatsapp_24h_window' : 'send_failed';
      await prisma.flowRun.update({
        where: { id: run.id },
        data: { status: 'FAILED', endedAt: new Date(), endReason: reason },
      });
      await event(run.id, run.userId, 'error', run.currentNodeKey, msg);
      await logEvent(
        run.userId,
        'ERROR',
        'flow.send_failed',
        reason === 'whatsapp_24h_window'
          ? 'Flow stopped: WhatsApp only allows replies within 24 hours of the customer’s last message.'
          : `Flow stopped: could not send a message (${msg})`,
      );
      return { ...res, status: 'FAILED', toAi: false, handoff: false };
    }
  }
  if (res.handoff) {
    await prisma.conversation.update({
      where: { id: ctx.conversation.id },
      data: { aiPausedUntil: new Date(Date.now() + HANDOFF_PAUSE_MS) },
    });
    await logEvent(
      run.userId,
      'WARN',
      'flow.handoff',
      `${ctx.contact.name ?? ctx.contact.externalId} asked for a person. The AI is paused on that chat for 24 hours.`,
    );
  }
  return res;
}

/* ---------------- persisting a step (inside the conversation lock) ---------------- */

async function applyStep(tx: Prisma.TransactionClient, run: FlowRun, res: StepResult) {
  const ended = res.status !== 'ACTIVE';
  // optimistic check: another worker must not have moved this run meanwhile
  const updated = await tx.flowRun.updateMany({
    where: { id: run.id, transitionSeq: run.transitionSeq },
    data: {
      status: res.status,
      currentNodeKey: res.state.nodeKey,
      vars: res.state.vars,
      repromptCount: res.state.repromptCount,
      waiting: res.state.waiting,
      waitingSince: res.state.waiting ? (run.waiting ? run.waitingSince : new Date()) : null,
      resumeAt: res.state.resumeAt ? new Date(res.state.resumeAt) : null,
      transitionSeq: { increment: 1 },
      ...(ended ? { endedAt: new Date(), endReason: res.endReason } : {}),
    },
  });
  if (!updated.count) throw new Error('flow run changed concurrently');
  if (res.visited.length)
    await tx.flowRunEvent.createMany({
      data: res.visited.map((k) => ({ runId: run.id, userId: run.userId, type: 'node', nodeKey: k })),
    });
  if (res.unmatched)
    await tx.flowRunEvent.create({
      data: { runId: run.id, userId: run.userId, type: 'unmatched', nodeKey: run.currentNodeKey },
    });
  if (ended)
    await tx.flowRunEvent.create({
      data: {
        runId: run.id,
        userId: run.userId,
        type: 'end',
        nodeKey: res.state.nodeKey,
        detail: `${res.status} ${res.endReason ?? ''}`.trim(),
      },
    });
}

const lock = (tx: Prisma.TransactionClient, conversationId: string) =>
  tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${conversationId}))`;

async function createRun(tx: Prisma.TransactionClient, flow: Flow, ctx: Ctx): Promise<FlowRun> {
  return tx.flowRun.create({
    data: {
      userId: flow.userId,
      flowId: flow.id,
      flowVersion: flow.publishedVersion,
      graph: flow.published as Prisma.InputJsonValue,
      conversationId: ctx.conversation.id,
      contactId: ctx.contact.id,
      channelId: ctx.channel.id,
      currentNodeKey: initialState(flow.published as unknown as FlowGraph).nodeKey,
      vars: {
        name: ctx.contact.name ?? '',
        phone: ctx.contact.phone ?? '',
        contact_tags: (ctx.contact.tags ?? []).join(','),
      },
    },
  });
}

async function startAndStep(tx: Prisma.TransactionClient, flow: Flow, ctx: Ctx) {
  const run = await createRun(tx, flow, ctx);
  await tx.flowRunEvent.create({
    data: { runId: run.id, userId: run.userId, type: 'start', nodeKey: run.currentNodeKey },
  });
  const res = step(flow.published as unknown as FlowGraph, runState(run), null, {
    fallback: flow.fallbackPolicy as FallbackPolicy,
    fallbackConfig: (flow.fallbackConfig ?? undefined) as Partial<FallbackConfig> | undefined,
  });
  await applyStep(tx, run, res);
  return { run, res };
}

/* ---------------- inbound ---------------- */

export interface FlowOutcome {
  /** a flow took this message */
  handled: boolean;
  /** the AI should also answer it */
  toAi: boolean;
}

/** Enabled, published flows for a channel in priority order. */
async function candidateFlows(userId: string, channelId: string) {
  const flows = await prisma.flow.findMany({
    where: { userId, enabled: true, status: 'PUBLISHED', published: { not: Prisma.AnyNull } },
    orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }],
  });
  return flows.filter((f) => !f.channelIds.length || f.channelIds.includes(channelId));
}

/**
 * Pipeline hook (after dedupe and Boss Mode, before the AI). Serialised per conversation with an
 * advisory lock; messages are sent after the transaction commits.
 */
export async function handleInboundFlows(
  ctx: Ctx & { user: Parameters<typeof flowsAllowed>[0] },
  input: { text: string; replyId?: string | null },
): Promise<FlowOutcome> {
  const none = { handled: false, toAi: false };
  if (!(await flowsAllowed(ctx.user))) return none;

  const outcome = await prisma.$transaction(
    async (tx) => {
      await lock(tx, ctx.conversation.id);
      const active = await tx.flowRun.findFirst({
        where: { conversationId: ctx.conversation.id, status: 'ACTIVE' },
      });
      if (active) {
        const flow = await tx.flow.findUnique({ where: { id: active.flowId } });
        const esc = escapeKind(input.text);
        if (esc) {
          const status = esc === 'human' ? 'HANDED_OFF' : 'CANCELLED';
          const res: StepResult = {
            state: runState(active),
            status,
            actions:
              esc === 'human'
                ? [{ kind: 'text', text: 'Okay, a person from our team will reply here.' }]
                : [],
            toAi: false,
            handoff: esc === 'human',
            endReason: `escape_${esc}`,
            visited: [],
            unmatched: false,
          };
          await applyStep(tx, active, res);
          if (esc === 'menu' && flow?.published) {
            const again = await startAndStep(tx, flow, ctx);
            return { run: again.run, res: again.res };
          }
          // "stop": the AI answers normally from now on
          return { run: active, res };
        }
        const res = step(active.graph as unknown as FlowGraph, runState(active), input, {
          fallback: (flow?.fallbackPolicy ?? 'reprompt') as FallbackPolicy,
          fallbackConfig: (flow?.fallbackConfig ?? undefined) as Partial<FallbackConfig> | undefined,
        });
        await applyStep(tx, active, res);
        return { run: active, res };
      }
      const firstMessage = ctx.contact.messageCount <= 1;
      for (const flow of await candidateFlows(ctx.channel.userId, ctx.channel.id)) {
        if (
          matchesTrigger(
            { triggerType: flow.triggerType, triggerConfig: flow.triggerConfig as unknown as TriggerConfig },
            { text: input.text, firstMessage },
          )
        )
          return startAndStep(tx, flow, ctx);
      }
      return null;
    },
    { timeout: 15_000 },
  );
  if (!outcome) return none;
  const res = await deliver(ctx, outcome.run, outcome.res);
  return { handled: true, toAi: res.toAi };
}

/* ---------------- owner actions ---------------- */

/** The owner replied by hand: active runs on that conversation pause. */
export async function pauseRunsForOwner(conversationId: string) {
  const runs = await prisma.flowRun.findMany({
    where: { conversationId, status: 'ACTIVE' },
    select: { id: true, userId: true, currentNodeKey: true },
  });
  if (!runs.length) return;
  // one update and one insert for all of them (B9)
  await prisma.$transaction([
    prisma.flowRun.updateMany({
      where: { id: { in: runs.map((r) => r.id) } },
      data: { status: 'PAUSED_BY_OWNER', endReason: 'owner_replied', transitionSeq: { increment: 1 } },
    }),
    prisma.flowRunEvent.createMany({
      data: runs.map((r) => ({
        runId: r.id,
        userId: r.userId,
        type: 'paused',
        nodeKey: r.currentNodeKey,
        detail: 'Owner replied',
      })),
    }),
  ]);
}

async function loadCtx(userId: string, conversationId: string): Promise<Ctx | null> {
  const c = await prisma.conversation.findFirst({
    where: { id: conversationId, userId },
    include: { channel: true, contact: true },
  });
  return c ? { conversation: c, channel: c.channel, contact: c.contact } : null;
}

export class FlowActionError extends Error {}

export async function startFlowForConversation(userId: string, conversationId: string, flowId: string) {
  const ctx = await loadCtx(userId, conversationId);
  if (!ctx) throw new FlowActionError('Conversation not found');
  const flow = await prisma.flow.findFirst({ where: { id: flowId, userId } });
  if (!flow?.published) throw new FlowActionError('Publish the flow first');
  const out = await prisma.$transaction(async (tx) => {
    await lock(tx, conversationId);
    const active = await tx.flowRun.findFirst({ where: { conversationId, status: 'ACTIVE' } });
    if (active) {
      await applyStep(tx, active, {
        state: runState(active),
        status: 'CANCELLED',
        actions: [],
        toAi: false,
        handoff: false,
        endReason: 'replaced_by_owner',
        visited: [],
        unmatched: false,
      });
    }
    return startAndStep(tx, flow, ctx);
  });
  await deliver(ctx, out.run, out.res);
  return out.run.id;
}

export async function stopRuns(userId: string, conversationId: string) {
  const runs = await prisma.flowRun.findMany({
    where: { userId, conversationId, status: { in: ['ACTIVE', 'PAUSED_BY_OWNER'] } },
    select: { id: true, currentNodeKey: true },
  });
  if (!runs.length) return 0;
  // one update and one insert for all of them (B9)
  await prisma.$transaction([
    prisma.flowRun.updateMany({
      where: { id: { in: runs.map((r) => r.id) } },
      data: {
        status: 'CANCELLED',
        endedAt: new Date(),
        endReason: 'stopped_by_owner',
        transitionSeq: { increment: 1 },
      },
    }),
    prisma.flowRunEvent.createMany({
      data: runs.map((r) => ({
        runId: r.id,
        userId,
        type: 'end',
        nodeKey: r.currentNodeKey,
        detail: 'Stopped by owner',
      })),
    }),
  ]);
  return runs.length;
}

/** Resume a paused run where it stopped (re-sends the pending question). Also lifts a handoff pause. */
export async function resumeRun(userId: string, conversationId: string) {
  await prisma.conversation.updateMany({
    where: { id: conversationId, userId },
    data: { aiPausedUntil: null },
  });
  const ctx = await loadCtx(userId, conversationId);
  if (!ctx) throw new FlowActionError('Conversation not found');
  const run = await prisma.flowRun.findFirst({
    where: { userId, conversationId, status: 'PAUSED_BY_OWNER' },
    orderBy: { startedAt: 'desc' },
  });
  if (!run) return null;
  try {
    await prisma.flowRun.update({
      where: { id: run.id },
      data: { status: 'ACTIVE', endReason: null, transitionSeq: { increment: 1 } },
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')
      throw new FlowActionError('Another flow is already running in this chat');
    throw err;
  }
  await event(run.id, userId, 'resumed', run.currentNodeKey);
  // re-send the question it was waiting on
  if (run.waiting && run.currentNodeKey) {
    const graph = run.graph as unknown as FlowGraph;
    const node = graph.nodes.find((n) => n.key === run.currentNodeKey);
    if (node) {
      const res = step({ nodes: graph.nodes }, { ...runState(run), waiting: false }, null, {
        fallback: 'reprompt',
      });
      const fresh = await prisma.flowRun.findUniqueOrThrow({ where: { id: run.id } });
      await prisma.$transaction((tx) => applyStep(tx, fresh, res));
      await deliver(ctx, fresh, res);
    }
  }
  return run.id;
}

/** Disabling or deleting a flow cancels its active runs. */
export async function cancelRunsForFlow(flowId: string, reason: string) {
  await prisma.flowRun.updateMany({
    where: { flowId, status: { in: ['ACTIVE', 'PAUSED_BY_OWNER'] } },
    data: { status: 'CANCELLED', endedAt: new Date(), endReason: reason },
  });
}

/* ---------------- minute tick ---------------- */

/** Resumes due wait nodes and times out questions left unanswered past the flow's timeout. */
export async function tickFlows(now = new Date()) {
  // per-flow timeout (wacrm-style policy, default 24 h, max 72 h); only runs older than 1 h are checked
  const waiting = await prisma.flowRun.findMany({
    where: { status: 'ACTIVE', waiting: true, waitingSince: { lt: new Date(now.getTime() - 3_600_000) } },
    select: {
      id: true,
      waitingSince: true,
      flow: { select: { fallbackPolicy: true, fallbackConfig: true } },
    },
    take: 500,
  });
  let timedOutCount = 0;
  for (const r of waiting) {
    const cfg = resolveFallback(r.flow.fallbackPolicy, r.flow.fallbackConfig);
    const check = checkRunTimeout(r.waitingSince!, cfg, now);
    if (!check.timedOut) continue;
    const res = await prisma.flowRun.updateMany({
      where: { id: r.id, status: 'ACTIVE' },
      data: { status: 'TIMED_OUT', endedAt: now, endReason: `no_answer_${cfg.timeoutHours}h` },
    });
    timedOutCount += res.count;
  }
  const timedOut = { count: timedOutCount };
  const due = await prisma.flowRun.findMany({
    where: { status: 'ACTIVE', resumeAt: { lte: now } },
    take: 50,
    orderBy: { resumeAt: 'asc' },
  });
  for (const r of due) {
    try {
      const ctx = await loadCtx(r.userId, r.conversationId);
      if (!ctx) continue;
      const flow = await prisma.flow.findUnique({ where: { id: r.flowId } });
      const out = await prisma.$transaction(async (tx) => {
        await lock(tx, r.conversationId);
        const fresh = await tx.flowRun.findUnique({ where: { id: r.id } });
        if (!fresh || fresh.status !== 'ACTIVE' || !fresh.resumeAt || fresh.resumeAt > now) return null;
        const res = step(fresh.graph as unknown as FlowGraph, runState(fresh), null, {
          fallback: (flow?.fallbackPolicy ?? 'reprompt') as FallbackPolicy,
          fallbackConfig: (flow?.fallbackConfig ?? undefined) as Partial<FallbackConfig> | undefined,
          now,
        });
        await applyStep(tx, fresh, res);
        return { run: fresh, res };
      });
      if (out) await deliver(ctx, out.run, out.res);
    } catch (err) {
      logger.warn({ err: (err as Error).message, runId: r.id }, 'flow resume failed');
    }
  }
  return { timedOut: timedOut.count, resumed: due.length };
}
