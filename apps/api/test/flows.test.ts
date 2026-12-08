import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FLOW_TEMPLATES, type FlowGraph } from '@cowork/shared';
import { encrypt, encryptJson } from '../src/lib/crypto.js';
import { sendOwnerReply } from '../src/services/pipeline.js';
import { tickFlows } from '../src/services/flows.js';
import { parseWebhook } from '../src/channels/whatsapp-cloud.js';
import { normalizeUpdate } from '../src/channels/telegram.js';
import { numberedMenu } from '../src/channels/index.js';
import { messagesThisMonth } from '../src/services/plan.js';
import { call, getApp, prisma, signup, type Session } from './helpers.js';

const sent: { url: string; body: Record<string, unknown> }[] = [];
let failTelegram: string | null = null;

beforeEach(() => {
  sent.length = 0;
  failTelegram = null;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    sent.push({ url, body });
    const json = (o: unknown, status = 200) =>
      new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
    if (/api\.openai\.com/.test(url))
      return json({
        choices: [{ message: { content: 'AI answer' } }],
        usage: { prompt_tokens: 1, completion_tokens: 1 },
      });
    if (/api\.telegram\.org/.test(url)) {
      if (failTelegram) return json({ ok: false, description: failTelegram }, 400);
      return json({ ok: true, result: { message_id: 1 } });
    }
    return json({ error: `unmocked ${url}` }, 500);
  });
});
afterEach(() => vi.restoreAllMocks());

async function tenant() {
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
      webhookSecret: 'tg-secret',
      encryptedConfig: encryptJson({ botToken: '123456:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghi' }),
    },
  });
  return { s, channel };
}

async function flowFrom(s: Session, template: string, patch: Record<string, unknown> = {}) {
  const f = (await call(s, 'POST', '/api/flows', { name: 'Flow', template })).json().flow;
  if (Object.keys(patch).length) await call(s, 'PUT', `/api/flows/${f.id}`, patch);
  const pub = await call(s, 'POST', `/api/flows/${f.id}/publish`);
  expect(pub.statusCode, pub.body).toBe(200);
  await call(s, 'PATCH', `/api/flows/${f.id}`, { enabled: true });
  return f.id as string;
}

let uid = 50_000;
const chat = 777001;
async function say(channelId: string, text: string) {
  uid++;
  return (await getApp()).inject({
    method: 'POST',
    url: `/webhooks/telegram/${channelId}`,
    headers: { 'x-telegram-bot-api-secret-token': 'tg-secret' },
    payload: {
      update_id: uid,
      message: {
        message_id: uid,
        date: 1,
        text,
        chat: { id: chat, type: 'private' },
        from: { id: chat, first_name: 'Ravi' },
      },
    },
  });
}
async function tap(channelId: string, data: string, title: string) {
  uid++;
  return (await getApp()).inject({
    method: 'POST',
    url: `/webhooks/telegram/${channelId}`,
    headers: { 'x-telegram-bot-api-secret-token': 'tg-secret' },
    payload: {
      update_id: uid,
      callback_query: {
        id: `cb${uid}`,
        data,
        from: { id: chat, first_name: 'Ravi' },
        message: {
          message_id: 1,
          chat: { id: chat, type: 'private' },
          reply_markup: { inline_keyboard: [[{ text: title, callback_data: data }]] },
        },
      },
    },
  });
}
const tgSends = () => sent.filter((x) => /sendMessage/.test(x.url)).map((x) => x.body);
const runOf = (userId: string) =>
  prisma.flowRun.findFirst({ where: { userId }, orderBy: { startedAt: 'desc' } });

describe('flows: pipeline', () => {
  it('runs a keyword flow with inline buttons, callbacks, questions and lead saving; AI is not used', async () => {
    const { s, channel } = await tenant();
    await flowFrom(s, 'lead_capture');
    await say(channel.id, 'I want a quote');
    expect(tgSends().at(-1)!.text).toMatch(/What is your name/);
    await say(channel.id, 'Ravi Kumar');
    expect(tgSends().at(-1)!.text).toBe('Thanks Ravi Kumar! Your phone number?');
    await say(channel.id, 'not a phone');
    expect(tgSends().at(-1)!.text).toMatch(/Your phone number/);
    await say(channel.id, '+91 98765 43210');
    expect(tgSends().at(-1)!.text).toMatch(/email/);
    await say(channel.id, 'Ravi@Example.com');
    expect(tgSends().at(-1)!.text).toBe('Got it, Ravi Kumar. Our team will contact you soon.');
    const lead = await prisma.lead.findFirst({ where: { userId: s.userId } });
    expect(lead).toMatchObject({ name: 'Ravi Kumar', phone: '919876543210', email: 'ravi@example.com' });
    expect((await runOf(s.userId))!.status).toBe('HANDED_OFF');
    // Tag contact node: the contact got the "lead" tag
    expect((await prisma.contact.findFirstOrThrow({ where: { userId: s.userId } })).tags).toEqual(['lead']);
    expect(sent.some((x) => /openai/.test(x.url))).toBe(false);
    // flow messages are SYSTEM + flowRunId, not AI replies
    const out = await prisma.message.findMany({ where: { userId: s.userId, direction: 'OUT' } });
    expect(out.every((m) => m.role === 'SYSTEM' && m.flowRunId)).toBe(true);
    expect(await messagesThisMonth(s.userId)).toBe(0);
  });

  it('Telegram buttons use inline keyboards and callback ids; the AI answers after an ai_agent node', async () => {
    const { s, channel } = await tenant();
    await flowFrom(s, 'welcome_menu');
    await say(channel.id, 'hello');
    const menu = tgSends().at(-1)!;
    expect(
      (menu.reply_markup as { inline_keyboard: { callback_data: string }[][] }).inline_keyboard
        .flat()
        .map((b) => b.callback_data),
    ).toEqual(['existing', 'new']);
    await tap(channel.id, 'new', 'New customer');
    expect(sent.some((x) => /answerCallbackQuery/.test(x.url))).toBe(true);
    const inbound = await prisma.message.findFirst({ where: { userId: s.userId, replyId: 'new' } });
    expect(inbound?.content).toBe('New customer');
    // ai_agent node: the AI answers the tap, and the contact was tagged
    expect(tgSends().at(-1)!.text).toBe('AI answer');
    expect((await prisma.contact.findFirstOrThrow({ where: { userId: s.userId } })).tags).toEqual([
      'new customer',
    ]);

    // a new FIRST_MESSAGE does not re-trigger; the AI answers
    await say(channel.id, 'thanks');
    expect(tgSends().at(-1)!.text).toBe('AI answer');
  });

  it('escape words stop or hand off; "menu" restarts', async () => {
    const { s, channel } = await tenant();
    await flowFrom(s, 'lead_capture');
    await say(channel.id, 'quote');
    await say(channel.id, 'menu');
    expect(await prisma.flowRun.count({ where: { userId: s.userId } })).toBe(2);
    await say(channel.id, 'human');
    const run = await runOf(s.userId);
    expect(run!.status).toBe('HANDED_OFF');
    const convo = await prisma.conversation.findFirstOrThrow({ where: { userId: s.userId } });
    expect(convo.aiPausedUntil!.getTime()).toBeGreaterThan(Date.now());
    await say(channel.id, 'anyone there?');
    expect(sent.some((x) => /openai/.test(x.url))).toBe(false);
    const last = await prisma.message.findFirst({
      where: { userId: s.userId, direction: 'IN' },
      orderBy: { createdAt: 'desc' },
    });
    expect(last!.error).toBe('handed_off');
  });

  it('an owner reply pauses the run; resume re-sends the question; stop cancels', async () => {
    const { s, channel } = await tenant();
    await flowFrom(s, 'lead_capture');
    await say(channel.id, 'quote');
    const convo = await prisma.conversation.findFirstOrThrow({ where: { userId: s.userId } });
    await sendOwnerReply(convo.id, s.userId, 'Hi, owner here');
    expect((await runOf(s.userId))!.status).toBe('PAUSED_BY_OWNER');
    await say(channel.id, 'Ravi');
    expect(tgSends().at(-1)!.text).toBe('AI answer');
    const panel = await call(s, 'GET', `/api/conversations/${convo.id}/flow`);
    expect(panel.json().run.status).toBe('PAUSED_BY_OWNER');
    const r = await call(s, 'POST', `/api/conversations/${convo.id}/flow/resume`);
    expect(r.statusCode).toBe(200);
    expect(tgSends().at(-1)!.text).toMatch(/What is your name/);
    expect((await runOf(s.userId))!.status).toBe('ACTIVE');
    expect((await call(s, 'POST', `/api/conversations/${convo.id}/flow/stop`)).json().stopped).toBe(1);
    const stopped = (await runOf(s.userId))!;
    expect(stopped).toMatchObject({ status: 'CANCELLED', endReason: 'stopped_by_owner' });
    expect(stopped.endedAt).toBeInstanceOf(Date);
    // the pause and the stop are each recorded on the run's timeline (written in one batch, B9)
    const events = await prisma.flowRunEvent.findMany({
      where: { runId: stopped.id, type: { in: ['paused', 'end'] } },
      orderBy: { createdAt: 'asc' },
    });
    expect(events.map((e) => [e.type, e.detail, e.userId])).toEqual([
      ['paused', 'Owner replied', s.userId],
      ['end', 'Stopped by owner', s.userId],
    ]);
  });

  it('runs even when the channel AI switch is off, but not without an active plan', async () => {
    const { s, channel } = await tenant();
    await flowFrom(s, 'lead_capture');
    await prisma.channel.update({ where: { id: channel.id }, data: { aiEnabled: false } });
    await say(channel.id, 'quote');
    expect(tgSends().at(-1)!.text).toMatch(/name/);
    const s2 = await tenant();
    await flowFrom(s2.s, 'lead_capture');
    await prisma.user.update({
      where: { id: s2.s.userId },
      data: { trialEndsAt: new Date(Date.now() - 1000) },
    });
    await say(s2.channel.id, 'quote');
    expect(await prisma.flowRun.count({ where: { userId: s2.s.userId } })).toBe(0);
  });

  it('disabling a flow cancels active runs; a failed send ends the run with a log', async () => {
    const { s, channel } = await tenant();
    const id = await flowFrom(s, 'lead_capture');
    await say(channel.id, 'quote');
    await call(s, 'PATCH', `/api/flows/${id}`, { enabled: false });
    expect((await runOf(s.userId))!.status).toBe('CANCELLED');

    await call(s, 'PATCH', `/api/flows/${id}`, { enabled: true });
    failTelegram = 'Forbidden: bot was blocked by the user';
    await say(channel.id, 'quote');
    const run = await runOf(s.userId);
    expect(run).toMatchObject({ status: 'FAILED', endReason: 'send_failed' });
    expect(await prisma.eventLog.count({ where: { userId: s.userId, type: 'flow.send_failed' } })).toBe(1);
  });

  it('uses the published snapshot: draft edits do not affect live runs until published', async () => {
    const { s, channel } = await tenant();
    const id = await flowFrom(s, 'lead_capture');
    const flow = (await call(s, 'GET', `/api/flows/${id}`)).json().flow;
    const draft: FlowGraph = structuredClone(flow.draft);
    (draft.nodes.find((n) => n.key === 'ask_name')!.config as { text: string }).text = 'NEW TEXT';
    await call(s, 'PUT', `/api/flows/${id}`, { draft });
    expect((await call(s, 'GET', `/api/flows/${id}`)).json().flow.hasUnpublishedChanges).toBe(true);
    await say(channel.id, 'quote');
    expect(tgSends().at(-1)!.text).toMatch(/What is your name/);
  });

  it('times out unanswered questions after 24 hours and resumes wait nodes from the tick', async () => {
    const { s, channel } = await tenant();
    await flowFrom(s, 'lead_capture');
    await say(channel.id, 'quote');
    const run = (await runOf(s.userId))!;
    await prisma.flowRun.update({
      where: { id: run.id },
      data: { waitingSince: new Date(Date.now() - 25 * 3_600_000) },
    });
    await tickFlows();
    expect((await prisma.flowRun.findUniqueOrThrow({ where: { id: run.id } })).status).toBe('TIMED_OUT');

    const s2 = await tenant();
    const graph: FlowGraph = {
      nodes: [
        { key: 'start', type: 'start', position: { x: 0, y: 0 }, config: { next: 'w' } },
        { key: 'w', type: 'wait', position: { x: 0, y: 0 }, config: { minutes: 5, next: 'm' } },
        {
          key: 'm',
          type: 'send_message',
          position: { x: 0, y: 0 },
          config: { text: 'Following up!', next: null },
        },
      ],
    };
    const f = (await call(s2.s, 'POST', '/api/flows', { name: 'Wait' })).json().flow;
    await call(s2.s, 'PUT', `/api/flows/${f.id}`, { draft: graph, triggerType: 'ANY_MESSAGE' });
    await call(s2.s, 'POST', `/api/flows/${f.id}/publish`);
    await call(s2.s, 'PATCH', `/api/flows/${f.id}`, { enabled: true });
    await say(s2.channel.id, 'hi');
    const r2 = (await runOf(s2.s.userId))!;
    expect(r2.resumeAt).toBeTruthy();
    await tickFlows(new Date(Date.now() + 6 * 60_000));
    expect((await prisma.flowRun.findUniqueOrThrow({ where: { id: r2.id } })).status).toBe('COMPLETED');
    expect(tgSends().at(-1)!.text).toBe('Following up!');
  });

  it('allows only one ACTIVE run per conversation (database guarantee)', async () => {
    const { s, channel } = await tenant();
    const id = await flowFrom(s, 'lead_capture');
    await say(channel.id, 'quote');
    const run = (await runOf(s.userId))!;
    await expect(
      prisma.flowRun.create({
        data: {
          ...run,
          id: undefined,
          transitionSeq: 0,
          startedAt: new Date(),
          flowId: id,
          graph: run.graph as object,
          vars: {},
        },
      }),
    ).rejects.toThrow();
  });
});

describe('flows: API', () => {
  it('validates, refuses to publish with errors, enforces the plan limit and duplicates', async () => {
    const { s } = await tenant();
    const f = (await call(s, 'POST', '/api/flows', { name: 'Blank' })).json().flow;
    const pub = await call(s, 'POST', `/api/flows/${f.id}/publish`);
    expect(pub.statusCode).toBe(400);
    expect(
      pub.json().details.issues.some((i: { message: string }) => /Start is not connected/.test(i.message)),
    ).toBe(true);
    expect((await call(s, 'PATCH', `/api/flows/${f.id}`, { enabled: true })).statusCode).toBe(400);
    expect((await call(s, 'POST', '/api/flows', { name: 'Second' })).statusCode).toBe(402); // trial: 1 flow
    expect((await call(s, 'POST', `/api/flows/${f.id}/duplicate`)).statusCode).toBe(402);
    expect((await call(s, 'GET', '/api/flows/templates')).json().templates).toHaveLength(
      FLOW_TEMPLATES.length,
    );
    const v = await call(s, 'POST', `/api/flows/${f.id}/validate`, { draft: FLOW_TEMPLATES[0]!.graph });
    expect(v.json().issues.filter((i: { level: string }) => i.level === 'error')).toEqual([]);
    expect(
      (
        await call(s, 'PUT', `/api/flows/${f.id}`, {
          draft: { nodes: [{ key: 'x', type: 'nope', position: { x: 0, y: 0 }, config: {} }] },
        })
      ).statusCode,
    ).toBe(400);
  });

  it('is invisible to other tenants', async () => {
    const a = await tenant();
    const b = await tenant();
    const id = await flowFrom(a.s, 'lead_capture');
    await say(a.channel.id, 'quote');
    const run = (await runOf(a.s.userId))!;
    for (const [m, url] of [
      ['GET', `/api/flows/${id}`],
      ['PUT', `/api/flows/${id}`],
      ['PATCH', `/api/flows/${id}`],
      ['POST', `/api/flows/${id}/publish`],
      ['POST', `/api/flows/${id}/duplicate`],
      ['GET', `/api/flows/${id}/runs`],
      ['GET', `/api/flows/runs/${run.id}`],
      ['DELETE', `/api/flows/${id}`],
    ] as const)
      expect((await call(b.s, m, url, m === 'GET' || m === 'DELETE' ? undefined : {})).statusCode, url).toBe(
        404,
      );
    expect((await call(b.s, 'GET', '/api/flows')).json().flows).toHaveLength(0);
    expect(
      (await call(b.s, 'POST', `/api/conversations/${run.conversationId}/flow/start`, { flowId: id }))
        .statusCode,
    ).toBe(400);
    expect(
      (await call(b.s, 'POST', `/api/conversations/${run.conversationId}/flow/stop`)).json().stopped,
    ).toBe(0);
    expect((await call(a.s, 'GET', `/api/flows/runs/${run.id}`)).json().events.length).toBeGreaterThan(0);
  });

  it('starts a flow manually from a conversation', async () => {
    const { s, channel } = await tenant();
    await say(channel.id, 'hello'); // AI answers, creates the conversation
    const f = (await call(s, 'POST', '/api/flows', { name: 'Manual', template: 'faq_bot' })).json().flow;
    await call(s, 'PUT', `/api/flows/${f.id}`, { triggerType: 'MANUAL' });
    await call(s, 'POST', `/api/flows/${f.id}/publish`);
    const convo = await prisma.conversation.findFirstOrThrow({ where: { userId: s.userId } });
    const r = await call(s, 'POST', `/api/conversations/${convo.id}/flow/start`, { flowId: f.id });
    expect(r.statusCode).toBe(200);
    expect(tgSends().at(-1)!.text).toBe('What can I help you with?');
    const runs = (await call(s, 'GET', `/api/flows/${f.id}/runs`)).json();
    expect(runs.runs).toHaveLength(1);
    expect(runs.nodeStats.list).toBe(1);
  });
});

describe('flows: channel adapters', () => {
  it('parses WhatsApp Cloud button / list reply ids', () => {
    const body = (interactive: unknown) => ({
      entry: [
        {
          changes: [
            {
              value: {
                metadata: { phone_number_id: 'P1' },
                messages: [{ from: '9199', id: 'w1', type: 'interactive', interactive }],
              },
            },
          ],
        },
      ],
    });
    expect(parseWebhook(body({ button_reply: { id: 'yes', title: 'Yes' } }), 'P1')[0]).toMatchObject({
      text: 'Yes',
      replyId: 'yes',
    });
    expect(parseWebhook(body({ list_reply: { id: 'r2', title: 'Row 2' } }), 'P1')[0]).toMatchObject({
      text: 'Row 2',
      replyId: 'r2',
    });
  });

  it('normalizes Telegram callback queries and ignores group chats', () => {
    const cb = (type: string) =>
      normalizeUpdate({
        update_id: 1,
        callback_query: {
          id: 'c1',
          data: 'b1',
          from: { id: 1 },
          message: {
            message_id: 2,
            chat: { id: 1, type },
            reply_markup: { inline_keyboard: [[{ text: 'Yes!', callback_data: 'b1' }]] },
          },
        },
      });
    expect(cb('private')).toMatchObject({ text: 'Yes!', replyId: 'b1', dedupeId: 'cb:c1' });
    expect(cb('group')).toBeNull();
  });

  it('renders numbered menus for WhatsApp QR', () => {
    expect(numberedMenu('Pick', [{ title: 'A' }, { title: 'B', description: 'bee' }])).toBe(
      'Pick\n\n1. A\n2. B - bee\n\nReply with a number.',
    );
  });
});
