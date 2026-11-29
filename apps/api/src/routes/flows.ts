import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Flow } from '@prisma/client';
import {
  BLANK_FLOW,
  FLOW_TEMPLATES,
  flowCreateSchema,
  flowGraphSchema,
  flowPatchSchema,
  flowStartSchema,
  flowUpdateSchema,
  validateFlow,
  validateFlowForActivation,
  resolveFallback,
  type FallbackPolicy,
  type FlowDTO,
  type FlowGraph,
  type TriggerConfig,
} from '@cowork/shared';
import { authenticate, user } from '../plugins/auth.js';
import { parse } from '../lib/validate.js';
import { badRequest, HttpError, notFound, paymentRequired } from '../lib/errors.js';
import { isFlagEnabled } from '../services/flags.js';
import { plan } from '../services/plans.js';
import {
  cancelRunsForFlow,
  FlowActionError,
  resumeRun,
  startFlowForConversation,
  stopRuns,
} from '../services/flows.js';
import { prisma } from '../db/client.js';

type Stats = FlowDTO['stats'];
const EMPTY_STATS: Stats = { runs30d: 0, completed30d: 0, handedOff30d: 0, active: 0, lastRunAt: null };

function toDTO(f: Flow, stats: Stats = EMPTY_STATS): FlowDTO {
  return {
    id: f.id,
    name: f.name,
    description: f.description,
    enabled: f.enabled,
    status: f.status,
    channelIds: f.channelIds,
    triggerType: f.triggerType,
    triggerConfig: f.triggerConfig as unknown as TriggerConfig,
    priority: f.priority,
    draft: f.draft as unknown as FlowGraph,
    publishedVersion: f.publishedVersion,
    publishedAt: f.publishedAt?.toISOString() ?? null,
    fallbackPolicy: f.fallbackPolicy as FallbackPolicy,
    fallbackConfig: (({ maxReprompts, onExhaust, timeoutHours }) => ({
      maxReprompts,
      onExhaust,
      timeoutHours,
    }))(resolveFallback(f.fallbackPolicy, f.fallbackConfig)),
    hasUnpublishedChanges: !f.published || JSON.stringify(f.published) !== JSON.stringify(f.draft),
    stats,
    createdAt: f.createdAt.toISOString(),
    updatedAt: f.updatedAt.toISOString(),
  };
}

async function statsFor(userId: string, flowIds: string[]): Promise<Map<string, Stats>> {
  const since = new Date(Date.now() - 30 * 86_400_000);
  const rows = await prisma.flowRun.groupBy({
    by: ['flowId', 'status'],
    where: { userId, flowId: { in: flowIds }, startedAt: { gte: since } },
    _count: { _all: true },
  });
  const out = new Map<string, Stats>();
  for (const id of flowIds) out.set(id, { ...EMPTY_STATS });
  for (const r of rows) {
    const s = out.get(r.flowId)!;
    s.runs30d += r._count._all;
    if (r.status === 'COMPLETED') s.completed30d += r._count._all;
    if (r.status === 'ACTIVE') s.active += r._count._all;
    if (r.status === 'HANDED_OFF' || r.status === 'AI_HANDOFF') s.handedOff30d += r._count._all;
  }
  const last = await prisma.flowRun.groupBy({
    by: ['flowId'],
    where: { userId, flowId: { in: flowIds } },
    _max: { startedAt: true },
  });
  for (const l of last) {
    const s = out.get(l.flowId);
    if (s) s.lastRunAt = l._max.startedAt?.toISOString() ?? null;
  }
  return out;
}

export async function flowRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticate);
  app.addHook('preHandler', async (req) => {
    if (!(await isFlagEnabled('flows', user(req).id)))
      throw new HttpError(404, 'Flows are not available yet', 'FEATURE_OFF');
  });

  const find = async (req: FastifyRequest) => {
    const { id } = req.params as { id: string };
    const f = await req.db.flow.findFirst({ where: { id } });
    if (!f) throw notFound('Flow not found');
    return f;
  };

  app.get('/flows/templates', async () => ({
    templates: FLOW_TEMPLATES.map(({ id, name, description, triggerType }) => ({
      id,
      name,
      description,
      triggerType,
    })),
  }));

  app.get('/flows', async (req) => {
    const flows = await req.db.flow.findMany({ orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }] });
    const stats = await statsFor(
      user(req).id,
      flows.map((f) => f.id),
    );
    return {
      flows: flows.map((f) => toDTO(f, stats.get(f.id))),
      usage: {
        used: flows.length,
        limit: Number.isFinite(plan(user(req).plan).limits.flows) ? plan(user(req).plan).limits.flows : null,
      },
    };
  });

  app.post('/flows', async (req, reply) => {
    const input = parse(flowCreateSchema, req.body);
    const u = user(req);
    const { flows } = plan(u.plan).limits;
    if ((await req.db.flow.count()) >= flows)
      throw paymentRequired(`Your plan allows ${flows} flow${flows === 1 ? '' : 's'}.`);
    const tpl = input.template ? FLOW_TEMPLATES.find((t) => t.id === input.template) : undefined;
    if (input.template && !tpl) throw badRequest('Unknown template');
    const f = await req.db.flow.create({
      data: {
        userId: u.id,
        name: input.name,
        description: input.description || tpl?.description || '',
        triggerType: tpl?.triggerType ?? 'KEYWORD',
        triggerConfig: (tpl?.triggerConfig ?? { keywords: [], match: 'exact' }) as object,
        draft: (tpl?.graph ?? BLANK_FLOW) as object,
      },
    });
    reply.code(201);
    return { flow: toDTO(f) };
  });

  app.get('/flows/:id', async (req) => {
    const f = await find(req);
    return {
      flow: toDTO(f, (await statsFor(user(req).id, [f.id])).get(f.id)),
      issues: validateFlow(f.draft as unknown as FlowGraph),
    };
  });

  /** Autosave from the builder. */
  app.put('/flows/:id', async (req) => {
    const f = await find(req);
    const input = parse(flowUpdateSchema, req.body);
    const updated = await req.db.flow.update({
      where: { id: f.id },
      data: {
        ...input,
        triggerConfig: input.triggerConfig as object | undefined,
        fallbackConfig: input.fallbackConfig
          ? ({ ...((f.fallbackConfig as object | null) ?? {}), ...input.fallbackConfig } as object)
          : undefined,
        draft: input.draft as object | undefined,
      },
    });
    return { flow: toDTO(updated), issues: validateFlow(updated.draft as unknown as FlowGraph) };
  });

  app.post('/flows/:id/validate', async (req) => {
    const f = await find(req);
    const body = (req.body ?? {}) as { draft?: unknown };
    const graph = body.draft ? parse(flowGraphSchema, body.draft) : (f.draft as unknown as FlowGraph);
    return { issues: validateFlow(graph) };
  });

  app.post('/flows/:id/publish', async (req) => {
    const f = await find(req);
    const graph = parse(flowGraphSchema, f.draft);
    const issues = validateFlowForActivation(
      {
        name: f.name,
        triggerType: f.triggerType,
        triggerConfig: f.triggerConfig as unknown as TriggerConfig,
      },
      graph,
    );
    const firstError = issues.find((i) => i.level === 'error');
    if (firstError)
      throw badRequest(firstError.nodeKey ? 'Fix the errors before publishing' : firstError.message, {
        issues,
      });
    const updated = await req.db.flow.update({
      where: { id: f.id },
      data: {
        status: 'PUBLISHED',
        published: graph as object,
        publishedVersion: { increment: 1 },
        publishedAt: new Date(),
      },
    });
    return { flow: toDTO(updated), issues };
  });

  app.patch('/flows/:id', async (req) => {
    const f = await find(req);
    const input = parse(flowPatchSchema, req.body);
    if (input.enabled && !f.published) throw badRequest('Publish the flow before turning it on');
    if (input.channelIds?.length) {
      const owned = await req.db.channel.count({ where: { id: { in: input.channelIds } } });
      if (owned !== new Set(input.channelIds).size) throw badRequest('Unknown channel');
    }
    const updated = await req.db.flow.update({ where: { id: f.id }, data: input });
    if (input.enabled === false && f.enabled) await cancelRunsForFlow(f.id, 'flow_disabled');
    return { flow: toDTO(updated) };
  });

  app.post('/flows/:id/duplicate', async (req, reply) => {
    const f = await find(req);
    const u = user(req);
    const { flows } = plan(u.plan).limits;
    if ((await req.db.flow.count()) >= flows)
      throw paymentRequired(`Your plan allows ${flows} flow${flows === 1 ? '' : 's'}.`);
    const copy = await req.db.flow.create({
      data: {
        userId: u.id,
        name: `${f.name} (copy)`.slice(0, 80),
        description: f.description,
        triggerType: f.triggerType,
        triggerConfig: f.triggerConfig as object,
        draft: f.draft as object,
        priority: f.priority,
        channelIds: f.channelIds,
        fallbackPolicy: f.fallbackPolicy,
        fallbackConfig: f.fallbackConfig ?? undefined,
      },
    });
    reply.code(201);
    return { flow: toDTO(copy) };
  });

  app.delete('/flows/:id', async (req) => {
    const f = await find(req);
    await req.db.flow.delete({ where: { id: f.id } });
    return { ok: true };
  });

  app.get('/flows/:id/runs', async (req) => {
    const f = await find(req);
    const runs = await req.db.flowRun.findMany({
      where: { flowId: f.id },
      orderBy: { startedAt: 'desc' },
      take: 50,
    });
    const contacts = await req.db.contact.findMany({
      where: { id: { in: [...new Set(runs.map((r) => r.contactId))] } },
      select: { id: true, name: true, externalId: true },
    });
    const byId = new Map(contacts.map((c) => [c.id, c]));
    const nodeStats = await req.db.flowRunEvent.groupBy({
      by: ['nodeKey'],
      where: {
        run: { flowId: f.id },
        type: 'node',
        createdAt: { gte: new Date(Date.now() - 30 * 86_400_000) },
      },
      _count: { _all: true },
    });
    return {
      runs: runs.map((r) => ({
        id: r.id,
        status: r.status,
        flowVersion: r.flowVersion,
        conversationId: r.conversationId,
        contact: byId.get(r.contactId)?.name ?? byId.get(r.contactId)?.externalId ?? 'Customer',
        currentNodeKey: r.currentNodeKey,
        startedAt: r.startedAt.toISOString(),
        endedAt: r.endedAt?.toISOString() ?? null,
        endReason: r.endReason,
      })),
      nodeStats: Object.fromEntries(nodeStats.map((n) => [n.nodeKey ?? '', n._count._all])),
    };
  });

  app.get('/flows/runs/:runId', async (req) => {
    const { runId } = req.params as { runId: string };
    const run = await req.db.flowRun.findFirst({ where: { id: runId } });
    if (!run) throw notFound('Run not found');
    const events = await req.db.flowRunEvent.findMany({
      where: { runId },
      orderBy: { createdAt: 'asc' },
      take: 500,
    });
    return {
      run: {
        ...run,
        graph: undefined,
        startedAt: run.startedAt.toISOString(),
        endedAt: run.endedAt?.toISOString() ?? null,
      },
      events: events.map((e) => ({
        type: e.type,
        nodeKey: e.nodeKey,
        detail: e.detail,
        at: e.createdAt.toISOString(),
      })),
    };
  });

  /* ---- from a conversation (inbox side panel) ---- */

  app.get('/conversations/:id/flow', async (req) => {
    const { id } = req.params as { id: string };
    const run = await req.db.flowRun.findFirst({
      where: { conversationId: id, status: { in: ['ACTIVE', 'PAUSED_BY_OWNER'] } },
      orderBy: { startedAt: 'desc' },
    });
    const flow = run
      ? await req.db.flow.findFirst({ where: { id: run.flowId }, select: { id: true, name: true } })
      : null;
    const convo = await req.db.conversation.findFirst({ where: { id }, select: { aiPausedUntil: true } });
    return {
      run: run && {
        id: run.id,
        status: run.status,
        currentNodeKey: run.currentNodeKey,
        startedAt: run.startedAt.toISOString(),
        /** variables collected so far (shown in the inbox side panel) */
        vars: Object.fromEntries(
          Object.entries((run.vars ?? {}) as Record<string, string>)
            .filter(([, v]) => v !== '')
            .slice(0, 30),
        ),
        flow,
      },
      aiPausedUntil: convo?.aiPausedUntil?.toISOString() ?? null,
    };
  });

  const wrap = async <T>(fn: () => Promise<T>) => {
    try {
      return await fn();
    } catch (err) {
      if (err instanceof FlowActionError) throw badRequest(err.message);
      throw err;
    }
  };

  app.post('/conversations/:id/flow/start', async (req) => {
    const { id } = req.params as { id: string };
    const { flowId } = parse(flowStartSchema, req.body);
    return { runId: await wrap(() => startFlowForConversation(user(req).id, id, flowId)) };
  });

  app.post('/conversations/:id/flow/stop', async (req) => {
    const { id } = req.params as { id: string };
    return { stopped: await stopRuns(user(req).id, id) };
  });

  app.post('/conversations/:id/flow/resume', async (req) => {
    const { id } = req.params as { id: string };
    return { runId: await wrap(() => resumeRun(user(req).id, id)) };
  });
}
