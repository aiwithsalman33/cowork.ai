import type { TenantDb } from '../db/tenant.js';

/**
 * The inbox side panel's flow state for one conversation: the running (or owner-paused) flow and
 * whether the AI is paused. Served by GET /conversations/:id/flow and folded into the thread poll
 * (docs/OPTIMIZATION.md F5/B6), so the open chat needs one request every few seconds, not two.
 */
export async function conversationFlowState(
  db: TenantDb,
  conversationId: string,
  /** pass it when the conversation row is already loaded; otherwise it is read here */
  aiPausedUntil?: Date | null,
) {
  const run = await db.flowRun.findFirst({
    where: { conversationId, status: { in: ['ACTIVE', 'PAUSED_BY_OWNER'] } },
    orderBy: { startedAt: 'desc' },
  });
  const flow = run
    ? await db.flow.findFirst({ where: { id: run.flowId }, select: { id: true, name: true } })
    : null;
  const paused =
    aiPausedUntil !== undefined
      ? aiPausedUntil
      : ((await db.conversation.findFirst({ where: { id: conversationId }, select: { aiPausedUntil: true } }))
          ?.aiPausedUntil ?? null);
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
    aiPausedUntil: paused?.toISOString() ?? null,
  };
}
