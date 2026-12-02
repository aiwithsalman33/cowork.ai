import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PLANS } from '@cowork/shared';
import { env } from '../src/config.js';
import { expireStaleCheckouts } from '../src/billing/dodo.js';
import { isPlanActive } from '../src/services/plan.js';
import { call, cookiesFrom, getApp, prisma, randomIp, signup, testOutbox, type Session } from './helpers.js';
import {
  dodoPayment,
  fakeDodo,
  PRODUCT,
  randomWebhookId,
  resetProductIds,
  sendWebhook,
  setProductIds,
  signWebhook,
  webhookBody,
  type FakeDodo,
} from './dodo-fake.js';

const STARTER_PAISE = PLANS.STARTER.priceInr * 100;
const GROWTH_PAISE = PLANS.GROWTH.priceInr * 100;
const days = (d: Date | null) => (d!.getTime() - Date.now()) / 86_400_000;

let dodo: FakeDodo;
beforeAll(() => setProductIds());
afterAll(() => resetProductIds());
beforeEach(() => {
  dodo = fakeDodo();
});
afterEach(() => dodo.restore());

/** Each checkout from its own IP: the route keeps its 10/minute rate limit. */
async function checkout(s: Session, plan: 'STARTER' | 'GROWTH' = 'STARTER', country?: string) {
  const app = await getApp();
  const res = await app.inject({
    method: 'POST',
    url: '/api/billing/checkout',
    cookies: s.cookies,
    headers: { 'x-csrf-token': s.csrf },
    remoteAddress: randomIp(),
    payload: { plan, ...(country ? { country } : {}) },
  });
  expect(res.statusCode).toBe(200);
  return res.json() as { orderId: string; checkoutUrl: string };
}

/** A succeeded payment for this order that the fake Dodo API knows about. */
function paid(s: Session, orderId: string, over: Partial<Parameters<typeof dodoPayment>[0]> = {}) {
  const p = dodoPayment({ orderId, userId: s.userId, amount: STARTER_PAISE, ...over });
  dodo.payments.set(p.payment_id, p);
  return p;
}

async function adminSession() {
  const app = await getApp();
  const s = await signup();
  await prisma.user.update({ where: { id: s.userId }, data: { role: 'ADMIN' } });
  const res = await app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { email: s.email, password: 'password123' },
    remoteAddress: randomIp(),
  });
  const cookies = cookiesFrom(res);
  return { ...s, cookies, csrf: cookies.pa_csrf! };
}

describe('Dodo checkout', () => {
  it('creates a Payment and a checkout session with the Admin price in paise, INR + UPI for India', async () => {
    const s = await signup({ name: 'Priya Buyer' });
    const { orderId, checkoutUrl } = await checkout(s, 'STARTER');
    expect(checkoutUrl).toBe('https://test.checkout.dodopayments.com/session/cks_test1');
    expect(orderId).toMatch(/^cw_[a-z0-9]+_[0-9a-f]{8}$/);

    const payment = await prisma.payment.findUniqueOrThrow({ where: { orderId } });
    expect(payment).toMatchObject({
      userId: s.userId,
      plan: 'STARTER',
      status: 'CREATED',
      provider: 'dodo',
      currency: 'INR',
      amountInr: PLANS.STARTER.priceInr,
      durationDays: PLANS.STARTER.durationDays,
      checkoutSessionId: 'cks_test1',
    });

    const req = dodo.sessions[0]!;
    expect(req.auth).toBe('Bearer dodo-test-api-key');
    expect(req.body).toMatchObject({
      product_cart: [{ product_id: PRODUCT.STARTER, quantity: 1, amount: STARTER_PAISE }],
      customer: { email: s.email, name: 'Priya Buyer' },
      billing_address: { country: 'IN' },
      billing_currency: 'INR',
      return_url: `http://localhost:3000/billing?order=${orderId}`,
      cancel_url: `http://localhost:3000/billing?order=${orderId}&cancelled=1`,
      metadata: { orderId, userId: s.userId, plan: 'STARTER' },
      feature_flags: {
        allow_discount_code: false,
        redirect_immediately: true,
        allow_currency_selection: false,
      },
    });
    expect(req.body.allowed_payment_method_types).toEqual(
      expect.arrayContaining(['upi_intent', 'upi_collect', 'credit', 'debit']),
    );
    // the phone is not ours to collect any more
    expect(JSON.stringify(req.body)).not.toContain('phone');
    expect(
      await prisma.auditLog.count({ where: { actorId: s.userId, action: 'billing.checkout_started' } }),
    ).toBe(1);
  });

  it('uses the price edited in Admin → Plans, and no INR/UPI options outside India', async () => {
    const s = await signup();
    await checkout(s, 'GROWTH', 'us');
    const body = dodo.sessions[0]!.body;
    expect(body.product_cart).toEqual([{ product_id: PRODUCT.GROWTH, quantity: 1, amount: GROWTH_PAISE }]);
    expect(body.billing_address).toEqual({ country: 'US' });
    expect(body.billing_currency).toBeUndefined();
    expect(body.allowed_payment_method_types).toBeUndefined();
  });

  it('a plan without a Dodo product id cannot be bought (400), and nothing is created', async () => {
    await setProductIds({ GROWTH: null });
    try {
      const s = await signup();
      const res = await call(s, 'POST', '/api/billing/checkout', { plan: 'GROWTH' });
      expect(res.statusCode).toBe(400);
      expect(res.json().error).toBe("This plan can't be bought online yet");
      expect(await prisma.payment.count({ where: { userId: s.userId } })).toBe(0);
      expect(dodo.sessions).toHaveLength(0);
    } finally {
      await setProductIds();
    }
  });

  it('is refused while billing is off, and while an admin is viewing as the user', async () => {
    const s = await signup();
    const app = await getApp();
    env.BILLING_ENABLED = false;
    try {
      const off = await call(s, 'POST', '/api/billing/checkout', { plan: 'STARTER' });
      expect(off.statusCode).toBe(400);
      expect(off.json().error).toMatch(/not switched on/);
      expect((await call(s, 'GET', '/api/billing')).json().billingEnabled).toBe(false);
      // the pricing page uses this to show WhatsApp instead of a checkout link
      expect((await app.inject({ method: 'GET', url: '/api/public/plans' })).json().billingEnabled).toBe(
        false,
      );
    } finally {
      env.BILLING_ENABLED = true;
    }
    expect((await call(s, 'GET', '/api/billing')).json().billingEnabled).toBe(true);
    const pub = (await app.inject({ method: 'GET', url: '/api/public/plans' })).json();
    expect(pub.billingEnabled).toBe(true);
    expect(pub.plans.find((p: { id: string }) => p.id === 'STARTER').dodoProductId).toMatch(/^pdt_/);

    const admin = await adminSession();
    const imp = await call(admin, 'POST', `/api/admin/users/${s.userId}/impersonate`);
    const jar = cookiesFrom(imp, admin.cookies);
    const asUser = { ...admin, cookies: jar, csrf: jar.pa_csrf! };
    const res = await call(asUser, 'POST', '/api/billing/checkout', { plan: 'STARTER' });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toMatch(/Admins cannot pay/);
    expect(dodo.sessions).toHaveLength(0);
  });

  it('rejects a bad country and accepts the old phone field without using it', async () => {
    const s = await signup();
    expect(
      (await call(s, 'POST', '/api/billing/checkout', { plan: 'STARTER', country: 'India' })).statusCode,
    ).toBe(400);
    const ok = await call(s, 'POST', '/api/billing/checkout', { plan: 'STARTER', phone: '9876543210' });
    expect(ok.statusCode).toBe(200);
  });

  it('a Dodo error is a generic 502; details stay in the logs and the order is closed', async () => {
    const s = await signup();
    dodo.failWith = 400;
    const res = await call(s, 'POST', '/api/billing/checkout', { plan: 'STARTER' });
    expect(res.statusCode).toBe(502);
    expect(res.json().error).toBe('Could not start the payment. Please try again.');
    expect(res.body).not.toContain('xyz');
    const p = await prisma.payment.findFirstOrThrow({ where: { userId: s.userId } });
    expect(p.status).toBe('FAILED');
  });
});

describe('Dodo webhook verification', () => {
  it('accepts a valid signature; rejects a bad one, a missing header and an old timestamp with 401', async () => {
    const data = { payment_id: 'pay_unknownOrder1', status: 'failed', metadata: {} };
    expect((await sendWebhook('payment.failed', data)).statusCode).toBe(200);

    const bad = await sendWebhook('payment.failed', data, { secret: Buffer.from('not-the-right-secret') });
    expect(bad.statusCode).toBe(401);
    expect(bad.json()).toEqual({ error: 'Unauthorized' });

    const body = webhookBody('payment.failed', data);
    const good = signWebhook(body);
    for (const drop of ['webhook-id', 'webhook-timestamp', 'webhook-signature']) {
      const headers = { ...good };
      delete headers[drop];
      expect((await sendWebhook('payment.failed', data, { headers })).statusCode).toBe(401);
    }

    // correctly signed, but replayed 6 minutes later: the SDK's 5-minute tolerance rejects it
    const old = await sendWebhook('payment.failed', data, { ts: Math.floor(Date.now() / 1000) - 360 });
    expect(old.statusCode).toBe(401);
    // the signature covers the body: a changed body with the old headers fails
    const tampered = await sendWebhook('payment.succeeded', data, { headers: good });
    expect(tampered.statusCode).toBe(401);
  });

  it('ignores event types we do not handle (200, nothing stored)', async () => {
    const id = randomWebhookId();
    const res = await sendWebhook('subscription.active', { subscription_id: 'sub_1' }, { id });
    expect(res.statusCode).toBe(200);
    expect(res.json().result).toBe('ignored');
    expect(await prisma.billingEvent.count({ where: { eventId: id } })).toBe(0);
  });
});

describe('Dodo payment confirmation', () => {
  it('payment.succeeded is confirmed with the API and applies the plan once, even when redelivered', async () => {
    const s = await signup();
    const { orderId } = await checkout(s);
    const p = paid(s, orderId);
    const id = randomWebhookId();

    const first = await sendWebhook('payment.succeeded', p, { id });
    expect(first.statusCode).toBe(200);
    expect(first.json().result).toBe('accepted');
    // the same webhook-id again (Dodo retry): recorded once, processed once
    const again = await sendWebhook('payment.succeeded', p, { id });
    expect(again.json().result).toBe('duplicate');
    expect(dodo.retrieves).toBe(1);
    expect(await prisma.billingEvent.findUnique({ where: { eventId: id } })).toMatchObject({
      userId: s.userId,
      type: 'payment.succeeded',
    });
    // only ids and statuses are stored, not the customer
    const stored = JSON.stringify(
      (await prisma.billingEvent.findUnique({ where: { eventId: id } }))!.payload,
    );
    expect(stored).not.toContain('buyer@test.dev');

    const u = await prisma.user.findUniqueOrThrow({ where: { id: s.userId } });
    expect(u.plan).toBe('STARTER');
    expect(u.subscriptionStatus).toBe('paid');
    expect(isPlanActive(u)).toBe(true);
    expect(days(u.currentPeriodEnd)).toBeGreaterThan(29.9);
    expect(days(u.currentPeriodEnd)).toBeLessThanOrEqual(30);

    const payment = await prisma.payment.findUniqueOrThrow({ where: { orderId } });
    expect(payment).toMatchObject({
      status: 'PAID',
      providerPaymentId: p.payment_id,
      amountPaidMinor: p.total_amount,
      taxMinor: p.tax,
    });
    expect(await prisma.eventLog.count({ where: { userId: s.userId, type: 'billing.paid' } })).toBe(1);
    expect(await prisma.auditLog.count({ where: { action: 'billing.paid', targetId: orderId } })).toBe(1);

    const bill = (await call(s, 'GET', '/api/billing')).json();
    expect(bill.payments[0]).toMatchObject({
      orderId,
      status: 'PAID',
      provider: 'dodo',
      providerPaymentId: p.payment_id,
      taxMinor: p.tax,
    });
  });

  it('the webhook and the return-page poll racing each other apply the plan exactly once', async () => {
    const s = await signup();
    const { orderId } = await checkout(s);
    const p = paid(s, orderId);
    const results = await Promise.all([
      sendWebhook('payment.succeeded', p),
      call(s, 'GET', `/api/billing/orders/${orderId}?payment_id=${p.payment_id}&status=succeeded`),
      call(s, 'GET', `/api/billing/orders/${orderId}?payment_id=${p.payment_id}&status=succeeded`),
      sendWebhook('payment.succeeded', p),
    ]);
    expect(results.map((r) => r.statusCode)).toEqual([200, 200, 200, 200]);
    const u = await prisma.user.findUniqueOrThrow({ where: { id: s.userId } });
    expect(days(u.currentPeriodEnd)).toBeLessThanOrEqual(30);
    expect(days(u.currentPeriodEnd)).toBeGreaterThan(29.9);
    expect(await prisma.eventLog.count({ where: { userId: s.userId, type: 'billing.paid' } })).toBe(1);
    expect((await call(s, 'GET', `/api/billing/orders/${orderId}`)).json().payment.status).toBe('PAID');
  });

  it('the return page confirms with Dodo; the browser alone changes nothing', async () => {
    const s = await signup();
    const { orderId } = await checkout(s);
    // back from checkout before paying (no payment id): stays open, Dodo is not even asked
    let res = await call(s, 'GET', `/api/billing/orders/${orderId}?status=succeeded`);
    expect(res.json().payment.status).toBe('CREATED');
    expect(dodo.retrieves).toBe(0);
    // a made-up payment id is checked with Dodo and ignored
    res = await call(
      s,
      'GET',
      `/api/billing/orders/${orderId}?payment_id=pay_doesNotExist1&status=succeeded`,
    );
    expect(res.statusCode).toBe(200);
    expect(res.json().payment.status).toBe('CREATED');
    // someone else's real payment (another order) is ignored too
    const other = await signup();
    const otherOrder = await checkout(other);
    const theirs = paid(other, otherOrder.orderId);
    res = await call(s, 'GET', `/api/billing/orders/${orderId}?payment_id=${theirs.payment_id}`);
    expect(res.json().payment.status).toBe('CREATED');
    expect((await prisma.user.findUniqueOrThrow({ where: { id: s.userId } })).plan).toBe('TRIAL');
    // still processing at the bank: we remember the payment id and keep waiting
    const pending = paid(s, orderId, { status: 'processing' });
    res = await call(s, 'GET', `/api/billing/orders/${orderId}?payment_id=${pending.payment_id}`);
    expect(res.json().payment).toMatchObject({ status: 'CREATED', providerPaymentId: pending.payment_id });
    // the bank confirms; the next poll (no query) finds it through the stored id
    dodo.payments.set(pending.payment_id, { ...pending, status: 'succeeded' });
    res = await call(s, 'GET', `/api/billing/orders/${orderId}`);
    expect(res.json().payment.status).toBe('PAID');
    // another user's order looks missing
    expect((await call(other, 'GET', `/api/billing/orders/${orderId}`)).statusCode).toBe(404);
  });

  it.each([
    ['a lower amount', { amount: STARTER_PAISE - 100 }, 'amount'],
    ['a payment for another user', { userId: 'someone-else' }, 'user'],
    ['a different currency', { currency: 'USD' }, 'currency'],
  ])('%s goes to REVIEW: no plan change, logged and the admin is emailed', async (_n, over, problem) => {
    env.ADMIN_EMAIL = 'owner@test.dev';
    try {
      const s = await signup();
      const { orderId } = await checkout(s);
      const p = paid(s, orderId, over);
      expect((await sendWebhook('payment.succeeded', p)).statusCode).toBe(200);
      const payment = await prisma.payment.findUniqueOrThrow({ where: { orderId } });
      expect(payment.status).toBe('REVIEW');
      expect(payment.error).toContain(problem);
      const u = await prisma.user.findUniqueOrThrow({ where: { id: s.userId } });
      expect(u.plan).toBe('TRIAL');
      expect(u.currentPeriodEnd).toBeNull();
      expect(
        await prisma.eventLog.count({ where: { userId: s.userId, type: 'billing.review', level: 'ERROR' } }),
      ).toBe(1);
      expect(testOutbox.some((m) => m.to === 'owner@test.dev' && m.subject.includes(orderId))).toBe(true);
      // the return page doesn't apply it either
      await call(s, 'GET', `/api/billing/orders/${orderId}?payment_id=${p.payment_id}`);
      expect((await prisma.user.findUniqueOrThrow({ where: { id: s.userId } })).plan).toBe('TRIAL');
    } finally {
      env.ADMIN_EMAIL = undefined;
    }
  });

  it('a higher pre-tax amount is fine; tax on top never counts against the price', async () => {
    const s = await signup();
    const { orderId } = await checkout(s);
    const p = paid(s, orderId, { amount: STARTER_PAISE, tax: 9000 });
    await sendWebhook('payment.succeeded', p);
    expect((await prisma.payment.findUniqueOrThrow({ where: { orderId } })).status).toBe('PAID');
  });

  it('payment.failed / payment.cancelled close the order; a later success in the same checkout still applies', async () => {
    const s = await signup();
    const { orderId } = await checkout(s);
    const failed = paid(s, orderId, { status: 'failed' });
    await sendWebhook('payment.failed', { ...failed, error_message: 'Card declined by the bank' });
    let payment = await prisma.payment.findUniqueOrThrow({ where: { orderId } });
    expect(payment).toMatchObject({ status: 'FAILED', error: 'Card declined by the bank' });

    const second = await checkout(s);
    await sendWebhook('payment.cancelled', paid(s, second.orderId, { status: 'cancelled' }));
    expect((await prisma.payment.findUniqueOrThrow({ where: { orderId: second.orderId } })).status).toBe(
      'CANCELLED',
    );

    // the customer retried with UPI in the same checkout and it went through
    await sendWebhook('payment.succeeded', paid(s, orderId));
    payment = await prisma.payment.findUniqueOrThrow({ where: { orderId } });
    expect(payment.status).toBe('PAID');
    expect((await prisma.user.findUniqueOrThrow({ where: { id: s.userId } })).plan).toBe('STARTER');
    // a late "failed" for the first attempt doesn't undo it
    await sendWebhook('payment.failed', failed);
    expect((await prisma.payment.findUniqueOrThrow({ where: { orderId } })).status).toBe('PAID');
  });

  it('refund.succeeded marks the payment REFUNDED without downgrading; dispute.opened alerts', async () => {
    env.ADMIN_EMAIL = 'owner@test.dev';
    try {
      const s = await signup();
      const { orderId } = await checkout(s);
      const p = paid(s, orderId);
      await sendWebhook('payment.succeeded', p);
      const refund = {
        refund_id: 'ref_test1',
        payment_id: p.payment_id,
        amount: p.total_amount,
        currency: 'INR',
        is_partial: false,
        status: 'succeeded',
        metadata: {},
      };
      expect((await sendWebhook('refund.succeeded', refund)).statusCode).toBe(200);
      const payment = await prisma.payment.findUniqueOrThrow({ where: { orderId } });
      expect(payment.status).toBe('REFUNDED');
      expect(payment.refundedAt).not.toBeNull();
      const u = await prisma.user.findUniqueOrThrow({ where: { id: s.userId } });
      expect(u.plan).toBe('STARTER');
      expect(isPlanActive(u)).toBe(true);
      expect(
        await prisma.eventLog.count({ where: { userId: s.userId, type: 'billing.refunded', level: 'WARN' } }),
      ).toBe(1);
      expect(testOutbox.some((m) => m.to === 'owner@test.dev' && /Refund issued/.test(m.subject))).toBe(true);
      // a refund can't be "re-paid" by a late success webhook
      await sendWebhook('payment.succeeded', p);
      expect((await prisma.payment.findUniqueOrThrow({ where: { orderId } })).status).toBe('REFUNDED');

      await sendWebhook('dispute.opened', {
        dispute_id: 'dsp_test1',
        payment_id: p.payment_id,
        amount: String(p.total_amount),
        currency: 'INR',
        dispute_stage: 'dispute',
        dispute_status: 'dispute_opened',
      });
      expect(
        await prisma.eventLog.count({ where: { userId: s.userId, type: 'billing.dispute', level: 'ERROR' } }),
      ).toBe(1);
      expect(testOutbox.some((m) => m.to === 'owner@test.dev' && /Dispute opened/.test(m.subject))).toBe(
        true,
      );
    } finally {
      env.ADMIN_EMAIL = undefined;
    }
  });

  it('a refund for a payment we never stored is found through the payment metadata', async () => {
    const s = await signup();
    const { orderId } = await checkout(s);
    // the success webhook never arrived; force the order PAID without the payment id
    await prisma.payment.update({ where: { orderId }, data: { status: 'PAID' } });
    const p = paid(s, orderId);
    await sendWebhook('refund.succeeded', { refund_id: 'ref_2', payment_id: p.payment_id, is_partial: true });
    const payment = await prisma.payment.findUniqueOrThrow({ where: { orderId } });
    expect(payment.status).toBe('REFUNDED');
    expect(payment.error).toMatch(/Partial refund/);
  });

  it('a refund for a payment Dodo says is not ours is acknowledged and ignored (no retry loop)', async () => {
    const res = await sendWebhook('refund.succeeded', { refund_id: 'ref_x', payment_id: 'pay_notOurs999' });
    expect(res.statusCode).toBe(200);
    expect(res.json().result).toBe('accepted');
  });

  it('if Dodo cannot be reached, the webhook answers 500 and the retry is processed (not skipped)', async () => {
    const s = await signup();
    const { orderId } = await checkout(s);
    const p = paid(s, orderId);
    const id = randomWebhookId();
    dodo.failWith = 503;
    const first = await sendWebhook('payment.succeeded', p, { id });
    expect(first.statusCode).toBe(500);
    expect(await prisma.billingEvent.count({ where: { eventId: id } })).toBe(0);
    dodo.failWith = null;
    const retry = await sendWebhook('payment.succeeded', p, { id });
    expect(retry.json().result).toBe('accepted');
    expect((await prisma.payment.findUniqueOrThrow({ where: { orderId } })).status).toBe('PAID');
  });

  it('a same-plan payment extends from the current end; a different plan starts today', async () => {
    const s = await signup();
    const end = new Date(Date.now() + 10 * 86_400_000);
    await prisma.user.update({
      where: { id: s.userId },
      data: { plan: 'STARTER', currentPeriodEnd: end, subscriptionStatus: 'paid' },
    });
    const renew = await checkout(s, 'STARTER');
    await sendWebhook('payment.succeeded', paid(s, renew.orderId));
    let u = await prisma.user.findUniqueOrThrow({ where: { id: s.userId } });
    expect(u.currentPeriodEnd!.getTime()).toBe(end.getTime() + 30 * 86_400_000);

    const upgrade = await checkout(s, 'GROWTH');
    await sendWebhook(
      'payment.succeeded',
      paid(s, upgrade.orderId, { amount: GROWTH_PAISE, plan: 'GROWTH' }),
    );
    u = await prisma.user.findUniqueOrThrow({ where: { id: s.userId } });
    expect(u.plan).toBe('GROWTH');
    expect(days(u.currentPeriodEnd)).toBeGreaterThan(29.9);
    expect(days(u.currentPeriodEnd)).toBeLessThanOrEqual(30);
  });
});

describe('legacy providers', () => {
  it('Cashfree and Razorpay webhooks are gone (404)', async () => {
    const app = await getApp();
    for (const url of ['/webhooks/cashfree', '/webhooks/razorpay']) {
      const res = await app.inject({ method: 'POST', url, payload: {} });
      expect(res.statusCode).toBe(404);
    }
  });

  it('old Cashfree payments still show in billing history, read-only', async () => {
    const s = await signup();
    await prisma.payment.create({
      data: {
        userId: s.userId,
        orderId: `cw_legacy_${Date.now()}`,
        plan: 'STARTER',
        amountInr: 499,
        durationDays: 30,
        status: 'PAID',
        cfPaymentId: '555',
        paidAt: new Date(),
      },
    });
    const bill = (await call(s, 'GET', '/api/billing')).json();
    expect(bill.payments[0]).toMatchObject({ provider: 'cashfree', status: 'PAID', amountInr: 499 });
    // the return page never sends a Cashfree order to Dodo
    await call(s, 'GET', `/api/billing/orders/${bill.payments[0].orderId}?payment_id=pay_abcdef12`);
    expect(dodo.retrieves).toBe(0);
  });
});

describe('expired checkouts', () => {
  it('marks unfinished Dodo checkouts older than 24 h FAILED, once a day, leaving Cashfree rows alone', async () => {
    const s = await signup();
    const old = new Date(Date.now() - 25 * 3600_000);
    const mk = (orderId: string, extra: object) =>
      prisma.payment.create({
        data: { userId: s.userId, orderId, plan: 'STARTER', amountInr: 499, durationDays: 30, ...extra },
      });
    const t = Date.now();
    await mk(`cw_old_${t}`, { provider: 'dodo', createdAt: old });
    await mk(`cw_new_${t}`, { provider: 'dodo' });
    await mk(`cw_processing_${t}`, { provider: 'dodo', createdAt: old, providerPaymentId: 'pay_slow1234' });
    await mk(`cw_cf_${t}`, { provider: 'cashfree', createdAt: old });

    expect(await expireStaleCheckouts(new Date(), true)).toBeGreaterThanOrEqual(1);
    const status = async (id: string) =>
      (await prisma.payment.findUniqueOrThrow({ where: { orderId: id } })).status;
    expect(await status(`cw_old_${t}`)).toBe('FAILED');
    expect((await prisma.payment.findUniqueOrThrow({ where: { orderId: `cw_old_${t}` } })).error).toBe(
      'Checkout expired',
    );
    expect(await status(`cw_new_${t}`)).toBe('CREATED');
    expect(await status(`cw_processing_${t}`)).toBe('CREATED');
    expect(await status(`cw_cf_${t}`)).toBe('CREATED');
    // the minute tick calls it every minute; it only runs again a day later
    await mk(`cw_old2_${t}`, { provider: 'dodo', createdAt: old });
    expect(await expireStaleCheckouts(new Date())).toBe(0);
    expect(await expireStaleCheckouts(new Date(Date.now() + 86_400_001))).toBeGreaterThanOrEqual(1);
    expect(await status(`cw_old2_${t}`)).toBe('FAILED');
  });
});

describe('admin: Dodo payments', () => {
  it('sets the Dodo product id per paid plan (validated); the trial never gets one', async () => {
    const admin = await adminSession();
    const plans = (await call(admin, 'GET', '/api/admin/plans')).json().plans;
    const starter = plans.find((p: { id: string }) => p.id === 'STARTER');
    expect(starter.dodoProductId).toBe(PRODUCT.STARTER);
    const { users: _u, customizedAt: _c, id: _id, interval: _i, ...body } = starter;
    expect(
      (await call(admin, 'PUT', '/api/admin/plans/STARTER', { ...body, dodoProductId: 'abc' })).statusCode,
    ).toBe(400);
    const ok = await call(admin, 'PUT', '/api/admin/plans/STARTER', {
      ...body,
      dodoProductId: 'pdt_newOne123',
    });
    expect(ok.json().plan.dodoProductId).toBe('pdt_newOne123');
    const cleared = await call(admin, 'PUT', '/api/admin/plans/STARTER', { ...body, dodoProductId: '' });
    expect(cleared.json().plan.dodoProductId).toBeNull();

    const trial = plans.find((p: { id: string }) => p.id === 'TRIAL');
    const { users: _tu, customizedAt: _tc, id: _tid, interval: _ti, ...tbody } = trial;
    const t = await call(admin, 'PUT', '/api/admin/plans/TRIAL', { ...tbody, dodoProductId: 'pdt_trialNo1' });
    expect(t.json().plan.dodoProductId).toBeNull();
    await call(admin, 'DELETE', '/api/admin/plans/TRIAL');
    await setProductIds();
  });

  it('lists a user’s payments and applies a REVIEW payment once (audited); overview counts it', async () => {
    const admin = await adminSession();
    const s = await signup();
    const before = (await call(admin, 'GET', '/api/admin/overview')).json().kpis;
    const { orderId } = await checkout(s);
    const p = paid(s, orderId, { amount: STARTER_PAISE - 1 });
    await sendWebhook('payment.succeeded', p);

    const detail = (await call(admin, 'GET', `/api/admin/users/${s.userId}`)).json();
    expect(detail.user.razorpaySubscriptionId).toBeUndefined();
    expect(detail.payments[0]).toMatchObject({
      orderId,
      status: 'REVIEW',
      provider: 'dodo',
      providerPaymentId: p.payment_id,
    });
    const mid = (await call(admin, 'GET', '/api/admin/overview')).json().kpis;
    expect(mid.paymentsReview30d).toBe(before.paymentsReview30d + 1);

    // not for normal users
    expect((await call(s, 'POST', `/api/admin/payments/${orderId}/apply-review`)).statusCode).toBe(403);
    const res = await call(admin, 'POST', `/api/admin/payments/${orderId}/apply-review`);
    expect(res.statusCode).toBe(200);
    expect(res.json().payment.status).toBe('PAID');
    const u = await prisma.user.findUniqueOrThrow({ where: { id: s.userId } });
    expect(u.plan).toBe('STARTER');
    expect(days(u.currentPeriodEnd)).toBeGreaterThan(29.9);
    expect(
      await prisma.auditLog.count({
        where: { actorId: admin.userId, action: 'billing.review_applied', targetId: orderId },
      }),
    ).toBe(1);
    // only once
    expect((await call(admin, 'POST', `/api/admin/payments/${orderId}/apply-review`)).statusCode).toBe(400);
    expect(await prisma.eventLog.count({ where: { userId: s.userId, type: 'billing.paid' } })).toBe(1);

    // refunded count
    await sendWebhook('refund.succeeded', {
      refund_id: 'ref_admin',
      payment_id: p.payment_id,
      is_partial: false,
    });
    const after = (await call(admin, 'GET', '/api/admin/overview')).json().kpis;
    expect(after.paymentsRefunded30d).toBe(before.paymentsRefunded30d + 1);
  });

  it('a manual plan change by the admin always gives one plan period', async () => {
    const admin = await adminSession();
    const s = await signup();
    await call(admin, 'PATCH', `/api/admin/users/${s.userId}`, { plan: 'GROWTH' });
    const u = await prisma.user.findUniqueOrThrow({ where: { id: s.userId } });
    expect(days(u.currentPeriodEnd)).toBeGreaterThan(29.9);
  });
});
