/**
 * Test doubles for Dodo Payments: a fake API behind a stubbed global fetch (the real SDK builds the
 * requests, so field names are exercised) and real Standard Webhooks signatures.
 */
import { createHmac, randomBytes } from 'node:crypto';
import { vi } from 'vitest';
import type { Prisma } from '@prisma/client';
import { PLANS, planToJSON } from '@cowork/shared';
import { prisma } from '../src/db/client.js';
import { refreshPlans } from '../src/services/plans.js';
import { getApp } from './helpers.js';

/** Same bytes as the whsec_ key in vitest.config.ts (whsec_ + base64 of this). */
const WEBHOOK_SECRET = Buffer.from('cowork-test-webhook-secret-32byte');

export const PRODUCT = { STARTER: 'pdt_starterTest01', GROWTH: 'pdt_growthTest01' } as const;

export async function setProductIds(ids: Partial<Record<'STARTER' | 'GROWTH', string | null>> = PRODUCT) {
  for (const [plan, id] of Object.entries(ids) as ['STARTER' | 'GROWTH', string | null][]) {
    const data = { ...planToJSON(PLANS[plan]), dodoProductId: id } as unknown as Prisma.InputJsonValue;
    await prisma.planSetting.upsert({ where: { plan }, create: { plan, data }, update: { data } });
  }
  await refreshPlans();
}

export async function resetProductIds() {
  await prisma.planSetting.deleteMany({ where: { plan: { in: ['STARTER', 'GROWTH'] } } });
  await refreshPlans();
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export interface FakeDodo {
  /** checkout session requests (parsed JSON body + auth header) */
  sessions: { body: Record<string, unknown>; auth: string | null }[];
  /** payments the fake API returns from GET /payments/{id} */
  payments: Map<string, Record<string, unknown>>;
  /** number of GET /payments calls */
  retrieves: number;
  /** make the next calls fail with this HTTP status */
  failWith: number | null;
  restore: () => void;
}

export function fakeDodo(): FakeDodo {
  const state: FakeDodo = {
    sessions: [],
    payments: new Map(),
    retrieves: 0,
    failWith: null,
    restore: () => spy.mockRestore(),
  };
  const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    if (url.host !== 'test.dodopayments.com') throw new Error(`unexpected fetch to ${url.host}`);
    if (state.failWith) return json(state.failWith, { message: 'internal provider detail xyz' });
    const method = (init?.method ?? 'GET').toUpperCase();
    const headers = new Headers(init?.headers as ConstructorParameters<typeof Headers>[0]);
    if (method === 'POST' && url.pathname === '/checkouts') {
      const n = state.sessions.length + 1;
      state.sessions.push({ body: JSON.parse(String(init!.body)), auth: headers.get('authorization') });
      return json(200, {
        session_id: `cks_test${n}`,
        checkout_url: `https://test.checkout.dodopayments.com/session/cks_test${n}`,
      });
    }
    const m = url.pathname.match(/^\/payments\/([^/]+)$/);
    if (method === 'GET' && m) {
      state.retrieves++;
      const p = state.payments.get(decodeURIComponent(m[1]!));
      return p ? json(200, p) : json(404, { message: 'Payment not found' });
    }
    return json(404, { message: 'not found' });
  });
  return state;
}

/** A Dodo payment object as GET /payments/{id} and the payment.* webhooks return it. */
export function dodoPayment(o: {
  orderId: string;
  userId: string;
  plan?: string;
  paymentId?: string;
  status?: string;
  /** pre-tax amount in paise */
  amount: number;
  tax?: number;
  currency?: string;
}) {
  const tax = o.tax ?? Math.round(o.amount * 0.18);
  return {
    payment_id: o.paymentId ?? `pay_${randomBytes(6).toString('hex')}`,
    business_id: 'bus_test',
    brand_id: 'bus_test',
    status: o.status ?? 'succeeded',
    total_amount: o.amount + tax,
    tax,
    currency: o.currency ?? 'INR',
    settlement_amount: o.amount + tax,
    settlement_currency: 'INR',
    metadata: { orderId: o.orderId, userId: o.userId, plan: o.plan ?? 'STARTER' },
    customer: { customer_id: 'cus_test', email: 'buyer@test.dev', name: 'Buyer' },
    billing: { country: 'IN' },
    refunds: [],
    disputes: [],
    created_at: new Date().toISOString(),
  };
}

export const randomWebhookId = () => `msg_${randomBytes(8).toString('hex')}`;

/** Real Standard Webhooks headers: v1,base64(HMAC-SHA256("{id}.{ts}.{body}", key)). */
export function signWebhook(
  body: string,
  opts: { id?: string; ts?: number; secret?: Buffer } = {},
): Record<string, string> {
  const id = opts.id ?? randomWebhookId();
  const ts = opts.ts ?? Math.floor(Date.now() / 1000);
  const sig = createHmac('sha256', opts.secret ?? WEBHOOK_SECRET)
    .update(`${id}.${ts}.${body}`)
    .digest('base64');
  return { 'webhook-id': id, 'webhook-timestamp': String(ts), 'webhook-signature': `v1,${sig}` };
}

export function webhookBody(type: string, data: Record<string, unknown>) {
  const payloadType = type.split('.')[0]!.replace(/^./, (c) => c.toUpperCase());
  return JSON.stringify({
    business_id: 'bus_test',
    type,
    timestamp: new Date().toISOString(),
    data: { payload_type: payloadType, ...data },
  });
}

/** POSTs a signed webhook. Pass `headers` to send exactly those instead (bad / missing ones). */
export async function sendWebhook(
  type: string,
  data: Record<string, unknown>,
  opts: { id?: string; ts?: number; secret?: Buffer; headers?: Record<string, string> } = {},
) {
  const app = await getApp();
  const body = webhookBody(type, data);
  const headers = opts.headers ?? signWebhook(body, opts);
  return app.inject({
    method: 'POST',
    url: '/webhooks/dodo',
    headers: { 'content-type': 'application/json', ...headers },
    payload: body,
  });
}
