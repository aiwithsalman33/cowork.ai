import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { encrypt, encryptJson } from '../src/lib/crypto.js';
import { call, getApp, prisma, signup, type Session } from './helpers.js';

/**
 * B1 (docs/OPTIMIZATION.md): Conversation.lastMessageDirection replaces the inbox's
 * "newest message of each chat" query. It must always equal what that query returned.
 */

let telegramFails = false;
beforeEach(() => {
  telegramFails = false;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input instanceof Request ? input.url : input);
    const json = (o: unknown, status = 200) =>
      new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
    if (/api\.openai\.com/.test(url))
      return json({
        choices: [{ message: { content: 'AI answer' } }],
        usage: { prompt_tokens: 1, completion_tokens: 1 },
      });
    if (/api\.telegram\.org\/bot[^/]+\/sendMessage/.test(url) && telegramFails)
      return json({ ok: false, error_code: 403, description: 'Forbidden: bot was blocked by the user' }, 403);
    if (/api\.telegram\.org/.test(url)) return json({ ok: true, result: { message_id: 1 } });
    return json({ error: `unmocked ${url}` }, 500);
  });
});
afterEach(() => vi.restoreAllMocks());

async function tenant(opts: { aiEnabled?: boolean } = {}) {
  const s = await signup();
  await prisma.apiKey.create({
    data: {
      userId: s.userId,
      provider: 'openai',
      model: 'gpt-4.1-mini',
      encryptedKey: encrypt('sk-test-123456789'),
      last4: '6789',
    },
  });
  await prisma.agent.update({
    where: { userId: s.userId },
    data: { provider: 'openai', model: 'gpt-4.1-mini' },
  });
  const channel = await prisma.channel.create({
    data: {
      userId: s.userId,
      type: 'TELEGRAM',
      name: '@bot',
      status: 'CONNECTED',
      webhookSecret: 'tg-secret-b1',
      aiEnabled: opts.aiEnabled ?? true,
      encryptedConfig: encryptJson({ botToken: '123456:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghi' }),
    },
  });
  return { s, channel };
}

let uid = 81_000;
async function say(channelId: string, text: string) {
  uid++;
  const res = await (
    await getApp()
  ).inject({
    method: 'POST',
    url: `/webhooks/telegram/${channelId}`,
    headers: { 'x-telegram-bot-api-secret-token': 'tg-secret-b1' },
    payload: {
      update_id: uid,
      message: {
        message_id: uid,
        date: 1,
        text,
        chat: { id: 881001, type: 'private' },
        from: { id: 881001, first_name: 'Ravi' },
      },
    },
  });
  expect(res.statusCode).toBe(200);
}

/** The old inbox rule: the direction of the conversation's newest message. */
async function newestDirection(conversationId: string) {
  const m = await prisma.message.findFirst({
    where: { conversationId },
    orderBy: { createdAt: 'desc' },
    select: { direction: true },
  });
  return m?.direction ?? null;
}

async function state(s: Session) {
  const convo = await prisma.conversation.findFirstOrThrow({ where: { userId: s.userId } });
  const list = (await call(s, 'GET', '/api/conversations')).json().conversations as {
    id: string;
    needsReply: boolean;
  }[];
  const row = list.find((c) => c.id === convo.id)!;
  // the column always agrees with what the old per-poll query returned
  expect(convo.lastMessageDirection).toBe(await newestDirection(convo.id));
  return { convo, direction: convo.lastMessageDirection, needsReply: row.needsReply };
}

describe('Conversation.lastMessageDirection (B1)', () => {
  it('inbound message → IN, and the inbox shows the chat as needing a reply', async () => {
    const { s, channel } = await tenant({ aiEnabled: false });
    await say(channel.id, 'Hello?');
    const st = await state(s);
    expect(st.direction).toBe('IN');
    expect(st.needsReply).toBe(true);
  });

  it('AI reply → OUT', async () => {
    const { s, channel } = await tenant();
    await say(channel.id, 'What are your timings?');
    const out = await prisma.message.findFirstOrThrow({ where: { userId: s.userId, direction: 'OUT' } });
    expect(out.role).toBe('ASSISTANT');
    const st = await state(s);
    expect(st.direction).toBe('OUT');
    expect(st.needsReply).toBe(false);
  });

  it('owner reply from the inbox → OUT', async () => {
    const { s, channel } = await tenant({ aiEnabled: false });
    await say(channel.id, 'Is anyone there?');
    const { convo } = await state(s);
    const res = await call(s, 'POST', `/api/conversations/${convo.id}/reply`, { text: 'Owner here' });
    expect(res.statusCode, res.body).toBe(200);
    const st = await state(s);
    expect(st.direction).toBe('OUT');
    expect(st.needsReply).toBe(false);
    // and a new customer message flips it back
    await say(channel.id, 'Thanks!');
    expect((await state(s)).needsReply).toBe(true);
  });

  it('flow message → OUT', async () => {
    const { s, channel } = await tenant();
    const f = (await call(s, 'POST', '/api/flows', { name: 'Flow', template: 'lead_capture' })).json().flow;
    expect((await call(s, 'POST', `/api/flows/${f.id}/publish`)).statusCode).toBe(200);
    await call(s, 'PATCH', `/api/flows/${f.id}`, { enabled: true });
    await say(channel.id, 'I want a quote');
    const out = await prisma.message.findFirstOrThrow({
      where: { userId: s.userId, direction: 'OUT' },
      orderBy: { createdAt: 'desc' },
    });
    expect(out.flowRunId).toBeTruthy();
    const st = await state(s);
    expect(st.direction).toBe('OUT');
    expect(st.needsReply).toBe(false);
  });

  it('a reply that failed to send still counts as the newest message, exactly as before', async () => {
    const { s, channel } = await tenant();
    telegramFails = true;
    await say(channel.id, 'Hi');
    const out = await prisma.message.findFirstOrThrow({ where: { userId: s.userId, direction: 'OUT' } });
    expect(out.status).toBe('FAILED');
    expect((await state(s)).direction).toBe('OUT');
  });

  it('the migration backfills existing conversations from their newest message', async () => {
    const { s, channel } = await tenant();
    const contact = await prisma.contact.create({
      data: { userId: s.userId, channelType: 'TELEGRAM', externalId: 'b1-backfill' },
    });
    const convo = await prisma.conversation.create({
      data: { userId: s.userId, channelId: channel.id, contactId: contact.id },
    });
    const at = (min: number) => new Date(Date.now() - min * 60_000);
    await prisma.message.createMany({
      data: [
        {
          userId: s.userId,
          conversationId: convo.id,
          direction: 'OUT',
          role: 'ASSISTANT',
          content: 'a',
          createdAt: at(3),
        },
        {
          userId: s.userId,
          conversationId: convo.id,
          direction: 'IN',
          role: 'USER',
          content: 'b',
          createdAt: at(1),
        },
        {
          userId: s.userId,
          conversationId: convo.id,
          direction: 'OUT',
          role: 'OWNER',
          content: 'c',
          createdAt: at(2),
        },
      ],
    });
    const empty = await prisma.conversation.create({
      data: {
        userId: s.userId,
        channelId: channel.id,
        contactId: (
          await prisma.contact.create({
            data: { userId: s.userId, channelType: 'TELEGRAM', externalId: 'b1-empty' },
          })
        ).id,
      },
    });
    expect(convo.lastMessageDirection).toBeNull();

    const sql = readFileSync(
      new URL(
        '../prisma/migrations/20261222100000_b1_conversation_last_direction/migration.sql',
        import.meta.url,
      ),
      'utf8',
    );
    const backfill = sql.slice(sql.indexOf('UPDATE "Conversation"')).trim().replace(/;$/, '');
    await prisma.$executeRawUnsafe(backfill);

    expect(
      (await prisma.conversation.findUniqueOrThrow({ where: { id: convo.id } })).lastMessageDirection,
    ).toBe('IN');
    expect(
      (await prisma.conversation.findUniqueOrThrow({ where: { id: empty.id } })).lastMessageDirection,
    ).toBeNull();
  });
});
