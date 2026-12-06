import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { encrypt, hmacSha256Hex } from '../src/lib/crypto.js';
import { CloudApiError } from '../src/channels/whatsapp-cloud.js';
import { call, getApp, prisma, signup, type Session } from './helpers.js';

const APP_SECRET = 'app-secret-0123456789';
const PHONE_ID = '1112223334';
const WABA = '5556667778';
let calls: { method: string; url: string; body: Record<string, unknown> }[] = [];
let subscribeFails = false;
let sendError: { status: number; code: number; message: string } | null = null;

beforeEach(() => {
  calls = [];
  subscribeFails = false;
  sendError = null;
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
    if (url.includes(`/${PHONE_ID}/messages`)) {
      if (sendError && body.type === 'text')
        return json({ error: { message: sendError.message, code: sendError.code } }, sendError.status);
      return json({ messages: [{ id: 'wamid.OUT1' }] });
    }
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

const connect = async (s: Session, extra: Record<string, unknown> = {}) =>
  (await getApp()).inject({
    method: 'POST',
    url: '/api/channels/whatsapp-cloud',
    cookies: s.cookies,
    headers: { 'x-csrf-token': s.csrf },
    remoteAddress: `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`,
    payload: {
      phoneNumberId: PHONE_ID,
      businessAccountId: WABA,
      accessToken: 'EAAG'.padEnd(40, 'x'),
      appSecret: APP_SECRET,
      ...extra,
    },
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

describe('WhatsApp Business API: failed sends', () => {
  it('a rejected send gives one failed reply with a plain reason: no duplicate AI replies, no fallback', async () => {
    const s = await growthTenant();
    const channelId = (await connect(s)).json().channel.id;
    sendError = { status: 400, code: 131030, message: 'Recipient phone number not in allowed list' };
    await postWebhook(channelId, textFrom('919812340000', 'wamid.IN9', 'Hi'));
    const out = await prisma.message.findMany({ where: { userId: s.userId, direction: 'OUT' } });
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ status: 'FAILED' });
    expect(out[0]!.error).toMatch(/test number/);
    const inbound = await prisma.message.findFirstOrThrow({ where: { userId: s.userId, direction: 'IN' } });
    expect(inbound.status).toBe('FAILED');
  });

  it('only temporary Meta errors are retryable', () => {
    expect(new CloudApiError('x', 500).retryable).toBe(true);
    expect(new CloudApiError('x', 429).retryable).toBe(true);
    expect(new CloudApiError('x', 0).retryable).toBe(true);
    expect(new CloudApiError('x', 400, 131030).retryable).toBe(false);
    expect(new CloudApiError('x', 401, 190).retryable).toBe(false);
  });

  it('template sync with a wrong account ID explains which ID to use', async () => {
    const s = await growthTenant();
    const channelId = (await connect(s)).json().channel.id;
    vi.restoreAllMocks();
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            error: {
              message: "Unsupported get request. Object with ID '1667855908214215' does not exist",
              code: 100,
            },
          }),
          { status: 400, headers: { 'content-type': 'application/json' } },
        ),
    );
    const res = await call(s, 'POST', `/api/channels/${channelId}/templates/sync`, {});
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toMatch(/WhatsApp Business Account ID/);
  });
});

describe('WhatsApp Business API: finding the right account when subscribing fails', () => {
  /** owner: the WABA holding PHONE_ID; manageable: WABAs that accept subscribed_apps */
  function stub(opts: {
    owner: string | null;
    manageable: string[];
    businesses?: { id: string; name: string }[];
    valid?: boolean;
  }) {
    vi.restoreAllMocks();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = decodeURIComponent(String(input instanceof Request ? input.url : input));
      const json = (o: unknown, status = 200) =>
        new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
      const nope = json(
        {
          error: { message: 'Object does not exist, cannot be loaded due to missing permissions', code: 100 },
        },
        400,
      );
      if (url.includes('/debug_token'))
        return json({
          data: {
            is_valid: opts.valid ?? true,
            app_id: '42',
            scopes: ['whatsapp_business_management', 'whatsapp_business_messaging'],
            granular_scopes: [{ scope: 'whatsapp_business_management' }],
          },
        });
      if (url.includes('/me/businesses'))
        return json({
          data: [{ id: '1', owned_whatsapp_business_accounts: { data: opts.businesses ?? [] } }],
        });
      const sub = url.match(/\/(\d+)\/subscribed_apps/);
      if (sub) return opts.manageable.includes(sub[1]!) ? json({ success: true }) : nope;
      const ph = url.match(/\/(\d+)\/phone_numbers/);
      if (ph)
        return ph[1] === opts.owner
          ? json({ data: [{ id: PHONE_ID }] })
          : opts.businesses?.some((b) => b.id === ph[1])
            ? json({ data: [] })
            : nope;
      if (url.includes(`/${PHONE_ID}?fields=`))
        return json({ id: PHONE_ID, display_phone_number: '+91 98000 11111' });
      return nope;
    });
  }

  it('finds the account that owns the phone number and uses it', async () => {
    const s = await growthTenant();
    stub({
      owner: '9998887776',
      manageable: ['9998887776'],
      businesses: [{ id: '9998887776', name: 'Zen Automations' }],
    });
    const res = await connect(s);
    expect(res.statusCode, res.body).toBe(201);
    const ch = await prisma.channel.findFirstOrThrow({ where: { userId: s.userId } });
    const { decryptJson } = await import('../src/lib/crypto.js');
    expect(decryptJson<{ businessAccountId: string }>(ch.encryptedConfig)!.businessAccountId).toBe(
      '9998887776',
    );
  });

  it('says "Full control" when the token sees the right account but cannot manage it', async () => {
    const s = await growthTenant();
    stub({ owner: WABA, manageable: [] });
    const res = await connect(s);
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toMatch(/Full control/);
  });

  it('lists the accounts the token can see when the number is not in the typed one', async () => {
    const s = await growthTenant();
    stub({ owner: null, manageable: [], businesses: [{ id: '1234500000', name: 'Other WABA' }] });
    const res = await connect(s);
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toMatch(/1234500000 \(Other WABA\)/);
    expect(res.json().details.accountsTheTokenCanSee).toEqual([{ id: '1234500000', name: 'Other WABA' }]);
  });

  it('explains when the token cannot see the account at all', async () => {
    const s = await growthTenant();
    stub({ owner: null, manageable: [] });
    const res = await connect(s);
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toMatch(/cannot see WhatsApp Business Account/);
  });
});
