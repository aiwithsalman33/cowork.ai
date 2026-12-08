import { describe, expect, it } from 'vitest';
import { call, prisma, signup, type Session } from './helpers.js';

/** F5/B6 (docs/OPTIMIZATION.md): incremental thread endpoint. */

type Msg = { id: string; direction: string; status: string; error: string | null; content: string };
type Thread = {
  conversation: { id: string };
  contact: { tags: string[]; lead: unknown };
  messages: Msg[];
  updates?: Msg[];
  hasMore?: boolean;
  reset?: boolean;
  flow?: { run: { status: string; flow: { name: string } | null } | null; aiPausedUntil: string | null };
  lastInboundAt?: string | null;
};

let n = 0;
async function chat(count: number) {
  const s = await signup();
  const channel = await prisma.channel.create({
    data: { userId: s.userId, type: 'TELEGRAM', name: '@t', status: 'CONNECTED', webhookSecret: 'x' },
  });
  const contact = await prisma.contact.create({
    data: { userId: s.userId, channelType: 'TELEGRAM', externalId: `thread-${n++}`, tags: ['vip'] },
  });
  const convo = await prisma.conversation.create({
    data: { userId: s.userId, channelId: channel.id, contactId: contact.id },
  });
  const base = Date.now() - count * 60_000;
  await prisma.message.createMany({
    data: Array.from({ length: count }, (_, i) => ({
      userId: s.userId,
      conversationId: convo.id,
      direction: i % 2 ? ('OUT' as const) : ('IN' as const),
      role: i % 2 ? ('ASSISTANT' as const) : ('USER' as const),
      status: i % 2 ? ('SENT' as const) : ('REPLIED' as const),
      content: `m${i}`,
      createdAt: new Date(base + i * 60_000),
    })),
  });
  // memory upkeep rows are never shown
  await prisma.message.create({
    data: {
      userId: s.userId,
      conversationId: convo.id,
      direction: 'OUT',
      role: 'SYSTEM',
      content: '[memory] updated customer profile',
      createdAt: new Date(base + count * 60_000 - 30_000),
    },
  });
  return { s, convo, contact, channel };
}

const get = async (s: Session, url: string) => {
  const res = await call(s, 'GET', url);
  expect(res.statusCode, res.body).toBe(200);
  return res.json() as Thread;
};
const contents = (t: { messages: Msg[] }) => t.messages.map((m) => m.content);

async function addMessage(
  s: Session,
  conversationId: string,
  data: Partial<Msg> & { offsetMs?: number } = {},
) {
  return prisma.message.create({
    data: {
      userId: s.userId,
      conversationId,
      direction: (data.direction as 'IN' | 'OUT') ?? 'IN',
      role: data.direction === 'OUT' ? 'OWNER' : 'USER',
      status: (data.status as 'PROCESSING') ?? 'RECEIVED',
      content: data.content ?? 'new',
      createdAt: new Date(Date.now() + (data.offsetMs ?? 0)),
    },
  });
}

describe('GET /conversations/:id/messages (F5/B6)', () => {
  it('without query params answers exactly as before: the newest 300, oldest first', async () => {
    const { s, convo } = await chat(320);
    const t = await get(s, `/api/conversations/${convo.id}/messages`);
    expect(t.messages).toHaveLength(300);
    expect(t.messages[0]!.content).toBe('m20');
    expect(t.messages.at(-1)!.content).toBe('m319');
    expect(Object.keys(t).sort()).toEqual(['contact', 'conversation', 'messages', 'summary']);
    expect(t.contact.tags).toEqual(['vip']);
  });

  it('limit=50 returns the newest page, hasMore, the flow state and the last inbound time', async () => {
    const { s, convo } = await chat(120);
    const t = await get(s, `/api/conversations/${convo.id}/messages?limit=50`);
    expect(contents(t)).toEqual(Array.from({ length: 50 }, (_, i) => `m${70 + i}`));
    expect(t.hasMore).toBe(true);
    expect(t.flow).toEqual({ run: null, aiPausedUntil: null });
    const lastIn = await prisma.message.findFirst({
      where: { conversationId: convo.id, direction: 'IN' },
      orderBy: { createdAt: 'desc' },
    });
    expect(t.lastInboundAt).toBe(lastIn!.createdAt.toISOString());
  });

  it('before=<id> loads earlier pages with no gaps or repeats, until hasMore is false', async () => {
    const { s, convo } = await chat(120);
    const first = await get(s, `/api/conversations/${convo.id}/messages?limit=50`);
    const all = [...first.messages];
    let more = first.hasMore;
    while (more) {
      const page = await get(s, `/api/conversations/${convo.id}/messages?before=${all[0]!.id}&limit=50`);
      all.unshift(...page.messages);
      more = page.hasMore;
    }
    expect(all.map((m) => m.content)).toEqual(Array.from({ length: 120 }, (_, i) => `m${i}`));
  });

  it('after=<id> returns only the newer messages', async () => {
    const { s, convo } = await chat(30);
    const first = await get(s, `/api/conversations/${convo.id}/messages?limit=50`);
    const last = first.messages.at(-1)!;

    const idle = await get(s, `/api/conversations/${convo.id}/messages?after=${last.id}`);
    expect(idle.messages).toEqual([]);
    expect(idle.conversation.id).toBe(convo.id);

    await addMessage(s, convo.id, { content: 'hello again', offsetMs: 1 });
    await addMessage(s, convo.id, { direction: 'OUT', status: 'SENT', content: 'owner answer', offsetMs: 2 });
    const poll = await get(s, `/api/conversations/${convo.id}/messages?after=${last.id}`);
    expect(contents(poll)).toEqual(['hello again', 'owner answer']);
    expect(poll.messages.some((m) => m.id === last.id)).toBe(false);

    const next = await get(s, `/api/conversations/${convo.id}/messages?after=${poll.messages.at(-1)!.id}`);
    expect(next.messages).toEqual([]);
  });

  it('delivery status changes of earlier messages still arrive with the poll', async () => {
    const { s, convo } = await chat(10);
    const out = await addMessage(s, convo.id, {
      direction: 'OUT',
      status: 'PROCESSING',
      content: 'sending…',
      offsetMs: 1,
    });
    const first = await get(s, `/api/conversations/${convo.id}/messages?limit=50`);
    expect(first.messages.at(-1)).toMatchObject({ id: out.id, status: 'PROCESSING' });

    // WhatsApp later reports the message as not delivered
    await prisma.message.update({
      where: { id: out.id },
      data: { status: 'FAILED', error: 'Number not on WhatsApp' },
    });
    const poll = await get(s, `/api/conversations/${convo.id}/messages?after=${out.id}`);
    expect(poll.messages).toEqual([]);
    expect(poll.updates!.find((m) => m.id === out.id)).toMatchObject({
      status: 'FAILED',
      error: 'Number not on WhatsApp',
    });
    expect(poll.updates!.length).toBeLessThanOrEqual(20);
    expect(poll.updates!.every((m) => !m.content.startsWith('[memory]'))).toBe(true);
  });

  it('the poll carries the flow panel state, so the panel needs no request of its own', async () => {
    const { s, convo, contact, channel } = await chat(4);
    const flow = await prisma.flow.create({
      data: { userId: s.userId, name: 'Welcome', status: 'PUBLISHED', triggerConfig: {}, draft: {} },
    });
    await prisma.flowRun.create({
      data: {
        userId: s.userId,
        flowId: flow.id,
        flowVersion: 1,
        graph: {},
        conversationId: convo.id,
        contactId: contact.id,
        channelId: channel.id,
        status: 'ACTIVE',
        vars: { name: 'Ravi', empty: '' },
      },
    });
    const first = await get(s, `/api/conversations/${convo.id}/messages?limit=50`);
    const poll = await get(s, `/api/conversations/${convo.id}/messages?after=${first.messages.at(-1)!.id}`);
    const panel = (await call(s, 'GET', `/api/conversations/${convo.id}/flow`)).json();
    expect(poll.flow).toEqual(panel); // same data as the panel's own endpoint
    expect(poll.flow!.run).toMatchObject({
      status: 'ACTIVE',
      flow: { name: 'Welcome' },
      vars: { name: 'Ravi' },
    });
  });

  it("is tenant-scoped: another tenant's chat is 404 and a message id from another chat is rejected", async () => {
    const a = await chat(5);
    const b = await chat(5);
    const bMsg = await prisma.message.findFirstOrThrow({ where: { conversationId: b.convo.id } });
    expect((await call(a.s, 'GET', `/api/conversations/${b.convo.id}/messages?limit=5`)).statusCode).toBe(
      404,
    );
    const res = await call(a.s, 'GET', `/api/conversations/${a.convo.id}/messages?after=${bMsg.id}`);
    expect(res.statusCode).toBe(400);
    expect(
      (await call(a.s, 'GET', `/api/conversations/${a.convo.id}/messages?after=x&before=y`)).statusCode,
    ).toBe(400);
  });

  it('a poll that is far behind starts over from the newest page', async () => {
    const { s, convo } = await chat(2);
    const first = await get(s, `/api/conversations/${convo.id}/messages?limit=50`);
    const at = Date.now() + 1000;
    await prisma.message.createMany({
      data: Array.from({ length: 305 }, (_, i) => ({
        userId: s.userId,
        conversationId: convo.id,
        direction: 'IN' as const,
        role: 'USER' as const,
        content: `late${i}`,
        createdAt: new Date(at + i),
      })),
    });
    const poll = await get(s, `/api/conversations/${convo.id}/messages?after=${first.messages.at(-1)!.id}`);
    expect(poll.reset).toBe(true);
    expect(poll.messages).toHaveLength(50);
    expect(poll.messages.at(-1)!.content).toBe('late304');
  });
});
