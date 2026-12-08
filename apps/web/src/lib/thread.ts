import type { ConversationDTO, MessageDTO } from '@cowork/shared/types';

/** The open chat as GET /conversations/:id/messages?limit=… returns it (docs/OPTIMIZATION.md F5/B6). */
export type Lead = {
  name: string;
  phone: string | null;
  email: string | null;
  interest: string | null;
  notes: string | null;
  createdAt: string;
} | null;

export type FlowState = {
  run: {
    id: string;
    status: string;
    currentNodeKey: string | null;
    startedAt: string;
    vars?: Record<string, string>;
    flow: { id: string; name: string } | null;
  } | null;
  aiPausedUntil: string | null;
};

export type Thread = {
  conversation: ConversationDTO;
  summary: string;
  contact: {
    profile: Record<string, string>;
    summary: string;
    tags: string[];
    firstSeenAt: string;
    lead: Lead;
  };
  messages: MessageDTO[];
  /** older messages exist ("Load earlier") */
  hasMore: boolean;
  flow: FlowState;
  lastInboundAt: string | null;
};

/** What a poll (?after=<last id>) returns. */
export type ThreadDelta = Omit<Thread, 'hasMore'> & {
  /** the 20 latest messages up to the cursor: their status may have changed since */
  updates: MessageDTO[];
  /** the poll was too far behind: this is a fresh newest page, replace everything */
  reset?: boolean;
  hasMore?: boolean;
};

const byTime = (a: MessageDTO, b: MessageDTO) =>
  a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

/**
 * Applies a poll to the chat on screen: new messages are appended, changed ones (delivery status,
 * errors) replaced, and the conversation, customer and flow details refreshed.
 */
export function mergeThread(prev: Thread, delta: ThreadDelta): Thread {
  if (delta.reset) {
    const { updates: _u, reset: _r, ...fresh } = delta;
    return { ...fresh, hasMore: delta.hasMore ?? false };
  }
  const byId = new Map(prev.messages.map((m) => [m.id, m]));
  const oldest = prev.messages[0];
  for (const m of delta.updates) {
    // a message on screen whose status changed, or one that was saved a moment late
    if (byId.has(m.id) || (oldest && byTime(m, oldest) >= 0)) byId.set(m.id, m);
  }
  for (const m of delta.messages) byId.set(m.id, m);
  return {
    conversation: delta.conversation,
    summary: delta.summary,
    contact: delta.contact,
    flow: delta.flow,
    lastInboundAt: delta.lastInboundAt,
    hasMore: prev.hasMore,
    messages: [...byId.values()].sort(byTime),
  };
}

/** Prepends a "Load earlier" page. */
export function prependPage(prev: Thread, page: { messages: MessageDTO[]; hasMore: boolean }): Thread {
  const seen = new Set(prev.messages.map((m) => m.id));
  return {
    ...prev,
    messages: [...page.messages.filter((m) => !seen.has(m.id)), ...prev.messages],
    hasMore: page.hasMore,
  };
}

/** Poll every 5 s while the chat is active, every 15 s after 2 quiet minutes. */
export function pollInterval(lastActivity: number, now = Date.now()) {
  return now - lastActivity < 120_000 ? 5_000 : 15_000;
}
