import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { encrypt, hmacSha256Hex } from '../src/lib/crypto.js';
import { call, getApp, prisma, signup, type Session } from './helpers.js';

const APP_SECRET = 'app-secret-0123456789';
const PHONE_ID = '1112223334';
const WABA = '5556667778';
let calls: { method: string; url: string; body: Record<string, unknown> }[] = [];
let subscribeFails = false;

beforeEach(() => {
  calls = [];
  subscribeFails = false;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    calls.push({ method, url, body });
    const json = (o: unknown, status = 200) =>
      new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
    if (/api\.openai\.com/.test(url))
      return json({
        choices: [{ message: { content: 'Hello! How can I help?' } }],
        usage: { prompt_tokens: 1, completion_tokens: 1 },
      });
    if (url.includes(`/${WABA}/subscribed_apps`))
      return subscribeFails
        ? json({ error: { message: 'Unsupported post request' } }, 400)
        : json({ success: true });
    if (url.includes(`/${PHONE_ID}/messages`)) return json({ messages: [{ id: 'wamid.OUT1' }] });
    if (url.includes(`/${PHONE_ID}?fields=`))
      return json({ id: PHONE_ID, display_phone_number: '+91 98000 11111', verified_name: 'Green Leaf' });
    return json({ error: `unmocked ${url}` }, 500);
  });
});
afterEach(() => vi.restoreAllMocks());

async function growthTenant(): Promise<Session> {
  const s = await signup();
  await prisma.user.update({
    where: { id: s.userId },
    data: { plan: 'GROWTH', currentPeriodEnd: new Date(Date.now() + 30 * 86_400_000) },
  });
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
  return s;
}

const connect = (s: Session, extra: Record<string, unknown> = {}) =>
  call(s, 'POST', '/api/channels/whatsapp-cloud', {
    phoneNumberId: PHONE_ID,
    businessAccountId: WABA,
    accessToken: 'EAAG'.padEnd(40, 'x'),
    appSecret: APP_SECRET,
    ...extra,
  });

async function postWebhook(channelId: string, payload: unknown, secret = APP_SECRET) {
  const raw = JSON.stringify(payload);
  return (await getApp()).inject({
    method: 'POST',
    url: `/webhooks/whatsapp/${channelId}`,
    headers: {
      'content-type': 'application/json',
      'x-hub-signature-256': `sha256=${hmacSha256Hex(secret, raw)}`,
    },
    payload: raw,
  });
}

const textFrom = (from: string, id: string, text: string) => ({
  object: 'whatsapp_business_account',
  entry: [
    {
      changes: [
        {
          field: 'messages',
          value: {
            metadata: { phone_number_id: PHONE_ID },
            contacts: [{ wa_id: from, profile: { name: 'New Customer' } }],
            messages: [{ from, id, type: 'text', text: { body: text } }],
          },
        },
      ],
    },
  ],
});

describe('WhatsApp Business API: anyone can message first', () => {
  it('connecting a number subscribes the app to the Business Account', async () => {
    const s = await growthTenant();
    const res = await connect(s);
    expect(res.statusCode, res.body).toBe(201);
    expect(calls.some((c) => c.method === 'POST' && c.url.includes(`/${WABA}/subscribed_apps`))).toBe(true);
  });

  it('refuses to connect when Meta will not deliver messages, and requires the Business Account ID', async () => {
    const s = await growthTenant();
    subscribeFails = true;
    const res = await connect(s);
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toMatch(/receive messages/);
    expect(await prisma.channel.count({ where: { userId: s.userId } })).toBe(0);
    subscribeFails = false;
    expect((await connect(s, { businessAccountId: undefined })).statusCode).toBe(400);
  });

  it('a stranger messages first (no opt-in, no template) and the AI replies with plain text', async () => {
    const s = await growthTenant();
    const channelId = (await connect(s)).json().channel.id;
    const res = await postWebhook(
      channelId,
      textFrom('919812345678', 'wamid.IN1', 'Hi, are you open today?'),
    );
    expect(res.statusCode).toBe(200);
    const send = calls.find(
      (c) => c.method === 'POST' && c.url.includes(`/${PHONE_ID}/messages`) && c.body.type === 'text',
    );
    expect(send?.body).toMatchObject({
      to: '919812345678',
      type: 'text',
      text: { body: 'Hello! How can I help?' },
    });
    const channel = await prisma.channel.findUniqueOrThrow({ where: { id: channelId } });
    expect(channel.status).toBe('CONNECTED');
    const contact = await prisma.contact.findFirstOrThrow({ where: { userId: s.userId } });
    expect(contact).toMatchObject({ name: 'New Customer', phone: '919812345678' });
  });

  it('rejects webhooks with a bad signature', async () => {
    const s = await growthTenant();
    const channelId = (await connect(s)).json().channel.id;
    const res = await postWebhook(
      channelId,
      textFrom('919800000001', 'wamid.IN2', 'hi'),
      'wrong-secret-0000000',
    );
    expect(res.statusCode).toBe(401);
    expect(await prisma.message.count({ where: { userId: s.userId } })).toBe(0);
  });

  it('Re-subscribe on an existing number subscribes again', async () => {
    const s = await growthTenant();
    const channelId = (await connect(s)).json().channel.id;
    calls = [];
    const res = await call(s, 'POST', `/api/channels/${channelId}/reconnect`);
    expect(res.statusCode).toBe(200);
    expect(calls.some((c) => c.url.includes(`/${WABA}/subscribed_apps`))).toBe(true);
  });
});
