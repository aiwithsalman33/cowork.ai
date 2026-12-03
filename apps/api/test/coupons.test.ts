import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PLANS, discountedPrice } from '@cowork/shared';
import { call, cookiesFrom, getApp, prisma, randomIp, signup, type Session } from './helpers.js';
import {
  dodoPayment,
  fakeDodo,
  resetProductIds,
  sendWebhook,
  setProductIds,
  type FakeDodo,
} from './dodo-fake.js';

let dodo: FakeDodo;
beforeAll(() => setProductIds());
afterAll(() => resetProductIds());
beforeEach(() => {
  dodo = fakeDodo();
});
afterEach(() => dodo.restore());

let seq = 0;
const uniqueCode = (p = 'AFF') => `${p}${Date.now().toString(36).toUpperCase()}${seq++}`;

async function adminSession(): Promise<Session> {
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

type CouponRes = {
  id: string;
  code: string;
  percentOff: number;
  links: { signup: string; login: string };
  signups: number;
  paid: number;
  revenueInr: number;
  active: boolean;
};

async function createCoupon(admin: Session, body: Record<string, unknown> = {}) {
  const res = await call(admin, 'POST', '/api/admin/coupons', {
    affiliateName: 'Ravi Kumar',
    percentOff: 20,
    code: uniqueCode(),
    ...body,
  });
  expect(res.statusCode).toBe(201);
  return res.json().coupon as CouponRes;
}

/** Signs up through an affiliate link, the way the web app sends it. */
async function signupWith(attribution: Record<string, unknown>) {
  const app = await getApp();
  const email = `aff${Date.now()}_${seq++}@test.dev`;
  const res = await app.inject({
    method: 'POST',
    url: '/api/auth/signup',
    remoteAddress: randomIp(),
    payload: { name: 'Affiliate Lead', email, password: 'password123', attribution },
  });
  expect(res.statusCode).toBe(201);
  const login = await app.inject({
    method: 'POST',
    url: '/api/auth/login',
    remoteAddress: randomIp(),
    payload: { email, password: 'password123' },
  });
  const cookies = cookiesFrom(login);
  return { cookies, csrf: cookies.pa_csrf!, userId: login.json().user.id as string, email };
}

async function checkout(s: Session, body: Record<string, unknown>) {
  const app = await getApp();
  return app.inject({
    method: 'POST',
    url: '/api/billing/checkout',
    cookies: s.cookies,
    headers: { 'x-csrf-token': s.csrf },
    remoteAddress: randomIp(),
    payload: body,
  });
}

async function checkCoupon(s: Session, code: string, plan = 'STARTER') {
  const app = await getApp();
  return app.inject({
    method: 'POST',
    url: '/api/billing/coupon',
    cookies: s.cookies,
    headers: { 'x-csrf-token': s.csrf },
    remoteAddress: randomIp(),
    payload: { code, plan },
  });
}

/** Pays an open order through a verified webhook, as Dodo would. */
async function payOrder(s: Session, orderId: string, amountPaise: number) {
  const p = dodoPayment({ orderId, userId: s.userId, amount: amountPaise });
  dodo.payments.set(p.payment_id, p);
  const res = await sendWebhook('payment.succeeded', p);
  expect(res.statusCode).toBe(200);
  return p;
}

describe('Admin: coupons', () => {
  it('creates a coupon with links carrying the code and UTM tags, and audits it', async () => {
    const admin = await adminSession();
    const code = uniqueCode('RAVI');
    const c = await createCoupon(admin, { code: code.toLowerCase(), affiliateName: 'Ravi Kumar & Co' });
    expect(c.code).toBe(code);
    const signupUrl = new URL(c.links.signup);
    expect(signupUrl.pathname).toBe('/signup');
    expect(signupUrl.searchParams.get('coupon')).toBe(code);
    expect(signupUrl.searchParams.get('utm_source')).toBe('ravi-kumar-co');
    expect(signupUrl.searchParams.get('utm_medium')).toBe('affiliate');
    expect(signupUrl.searchParams.get('utm_campaign')).toBe(code.toLowerCase());
    const loginUrl = new URL(c.links.login);
    expect(loginUrl.pathname).toBe('/login');
    expect(loginUrl.searchParams.get('next')).toBe('/billing');
    expect(loginUrl.searchParams.get('coupon')).toBe(code);

    const audit = await prisma.auditLog.findFirst({ where: { action: 'coupon.create', targetId: c.id } });
    expect(audit).not.toBeNull();
  });

  it('generates a code when none is given, and refuses a duplicate code', async () => {
    const admin = await adminSession();
    const generated = await createCoupon(admin, { code: '' });
    expect(generated.code).toMatch(/^CW-[A-Z2-9]{6}$/);
    const dup = await call(admin, 'POST', '/api/admin/coupons', {
      affiliateName: 'Someone',
      percentOff: 10,
      code: generated.code,
    });
    expect(dup.statusCode).toBe(409);
  });

  it('validates the percentage and the code, and is admin only', async () => {
    const admin = await adminSession();
    for (const percentOff of [0, 91, 12.5]) {
      const res = await call(admin, 'POST', '/api/admin/coupons', { affiliateName: 'X Y', percentOff });
      expect(res.statusCode).toBe(400);
    }
    const badCode = await call(admin, 'POST', '/api/admin/coupons', {
      affiliateName: 'X Y',
      percentOff: 10,
      code: 'no spaces!',
    });
    expect(badCode.statusCode).toBe(400);

    const user = await signup();
    expect((await call(user, 'GET', '/api/admin/coupons')).statusCode).toBe(403);
    expect(
      (await call(user, 'POST', '/api/admin/coupons', { affiliateName: 'Me Me', percentOff: 90 })).statusCode,
    ).toBe(403);
  });

  it('switches a coupon off and on (audited); a switched-off coupon is refused', async () => {
    const admin = await adminSession();
    const c = await createCoupon(admin);
    const off = await call(admin, 'PATCH', `/api/admin/coupons/${c.id}`, { active: false });
    expect(off.statusCode).toBe(200);
    expect(off.json().coupon.active).toBe(false);
    expect(await prisma.auditLog.count({ where: { action: 'coupon.update', targetId: c.id } })).toBe(1);

    const buyer = await signup();
    const res = await checkCoupon(buyer, c.code);
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toMatch(/isn't valid/);

    await call(admin, 'PATCH', `/api/admin/coupons/${c.id}`, { active: true, percentOff: 30 });
    expect((await checkCoupon(buyer, c.code)).json().percentOff).toBe(30);
  });
});

describe('Signup attribution', () => {
  it('stores UTM tags, referrer and the coupon from the link; the admin sees them on the user', async () => {
    const admin = await adminSession();
    const c = await createCoupon(admin, { affiliateName: 'Meera' });
    const lead = await signupWith({
      utmSource: 'meera',
      utmMedium: 'affiliate',
      utmCampaign: c.code.toLowerCase(),
      utmTerm: 'dentist',
      utmContent: 'story',
      referrer: 'https://instagram.com/',
      coupon: c.code.toLowerCase(),
    });
    const detail = (await call(admin, 'GET', `/api/admin/users/${lead.userId}`)).json();
    expect(detail.attribution).toMatchObject({
      utmSource: 'meera',
      utmMedium: 'affiliate',
      utmCampaign: c.code.toLowerCase(),
      utmTerm: 'dentist',
      utmContent: 'story',
      referrer: 'https://instagram.com/',
      coupon: { id: c.id, code: c.code, affiliateName: 'Meera', percentOff: 20 },
    });
    const list = (await call(admin, 'GET', '/api/admin/coupons')).json().coupons as CouponRes[];
    expect(list.find((x) => x.id === c.id)!.signups).toBe(1);

    // the Billing page pre-fills it
    expect((await call(lead, 'GET', '/api/billing')).json().suggestedCoupon).toEqual({
      code: c.code,
      percentOff: 20,
    });
  });

  it('ignores an unknown coupon and junk attribution instead of failing the signup', async () => {
    const lead = await signupWith({ coupon: 'NOPE-NOT-REAL', utmSource: 'x'.repeat(500), referrer: 42 });
    const u = await prisma.user.findUniqueOrThrow({ where: { id: lead.userId } });
    expect(u.signupCouponId).toBeNull();
    expect(u.utmSource).toHaveLength(100);
    expect(u.signupReferrer).toBeNull();
    expect((await call(lead, 'GET', '/api/billing')).json().suggestedCoupon).toBeNull();

    const plain = await signup();
    const p = await prisma.user.findUniqueOrThrow({ where: { id: plain.userId } });
    expect([p.utmSource, p.signupCouponId, p.signupReferrer]).toEqual([null, null, null]);
  });

  it('looks up a coupon publicly for the signup banner, without revealing switched-off ones', async () => {
    const app = await getApp();
    const admin = await adminSession();
    const c = await createCoupon(admin, { percentOff: 15 });
    const ok = await app.inject({ method: 'GET', url: `/api/public/coupons/${c.code.toLowerCase()}` });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toEqual({ code: c.code, percentOff: 15, plans: [] });
    await call(admin, 'PATCH', `/api/admin/coupons/${c.id}`, { active: false });
    expect((await app.inject({ method: 'GET', url: `/api/public/coupons/${c.code}` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: '/api/public/coupons/%20bad%20' })).statusCode).toBe(404);
  });
});

describe('Checkout with a coupon', () => {
  it('charges the discounted price at Dodo and applies the plan when that amount is paid', async () => {
    const admin = await adminSession();
    const c = await createCoupon(admin, { percentOff: 20 });
    const buyer = await signup();
    const expected = discountedPrice(PLANS.STARTER.priceInr, 20);

    const quote = await checkCoupon(buyer, c.code.toLowerCase());
    expect(quote.statusCode).toBe(200);
    expect(quote.json()).toEqual({
      code: c.code,
      percentOff: 20,
      priceInr: PLANS.STARTER.priceInr,
      discountedInr: expected,
    });

    const res = await checkout(buyer, { plan: 'STARTER', coupon: c.code });
    expect(res.statusCode).toBe(200);
    const { orderId } = res.json();
    const cart = dodo.sessions.at(-1)!.body.product_cart as { amount: number }[];
    expect(cart[0]!.amount).toBe(expected * 100);
    expect((dodo.sessions.at(-1)!.body.metadata as Record<string, string>).coupon).toBe(c.code);

    const order = await prisma.payment.findUniqueOrThrow({ where: { orderId } });
    expect(order).toMatchObject({
      amountInr: expected,
      listPriceInr: PLANS.STARTER.priceInr,
      couponId: c.id,
      couponCode: c.code,
      discountPercent: 20,
    });

    await payOrder(buyer, orderId, expected * 100);
    const paid = await prisma.payment.findUniqueOrThrow({ where: { orderId } });
    expect(paid.status).toBe('PAID');
    expect((await prisma.user.findUniqueOrThrow({ where: { id: buyer.userId } })).plan).toBe('STARTER');

    const billing = (await call(buyer, 'GET', '/api/billing')).json();
    expect(billing.payments[0]).toMatchObject({
      couponCode: c.code,
      discountPercent: 20,
      amountInr: expected,
    });

    const stats = ((await call(admin, 'GET', '/api/admin/coupons')).json().coupons as CouponRes[]).find(
      (x) => x.id === c.id,
    )!;
    expect([stats.paid, stats.revenueInr]).toEqual([1, expected]);
    const uses = (await call(admin, 'GET', `/api/admin/coupons/${c.id}/uses`)).json();
    expect(uses.payments).toHaveLength(1);
    expect(uses.payments[0].user.id).toBe(buyer.userId);
  });

  it('still sends a payment below the discounted price to review', async () => {
    const admin = await adminSession();
    const c = await createCoupon(admin, { percentOff: 10 });
    const buyer = await signup();
    const { orderId } = (await checkout(buyer, { plan: 'STARTER', coupon: c.code })).json();
    await payOrder(buyer, orderId, discountedPrice(PLANS.STARTER.priceInr, 50) * 100);
    expect((await prisma.payment.findUniqueOrThrow({ where: { orderId } })).status).toBe('REVIEW');
  });

  it('refuses a bad coupon at checkout with the reason, and starts no payment', async () => {
    const buyer = await signup();
    const res = await checkout(buyer, { plan: 'STARTER', coupon: 'NOT-A-CODE' });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toMatch(/isn't valid/);
    expect(await prisma.payment.count({ where: { userId: buyer.userId } })).toBe(0);
    expect(dodo.sessions).toHaveLength(0);
  });

  it('enforces plan, expiry, usage limit and once per user', async () => {
    const admin = await adminSession();
    const buyer = await signup();

    const growthOnly = await createCoupon(admin, { plans: ['GROWTH'] });
    expect((await checkCoupon(buyer, growthOnly.code, 'STARTER')).json().error).toMatch(/doesn't apply/);
    expect((await checkCoupon(buyer, growthOnly.code, 'GROWTH')).statusCode).toBe(200);

    const expired = await createCoupon(admin, { expiresAt: new Date(Date.now() - 60_000).toISOString() });
    expect((await checkCoupon(buyer, expired.code)).json().error).toMatch(/expired/);

    const once = await createCoupon(admin, { maxRedemptions: 1, oncePerUser: true });
    const first = (await checkout(buyer, { plan: 'STARTER', coupon: once.code })).json();
    await payOrder(buyer, first.orderId, discountedPrice(PLANS.STARTER.priceInr, 20) * 100);
    expect((await checkCoupon(buyer, once.code)).json().error).toMatch(/fully used/);
    const other = await signup();
    expect((await checkCoupon(other, once.code)).json().error).toMatch(/fully used/);

    const reusable = await createCoupon(admin, { oncePerUser: true });
    const r1 = (await checkout(buyer, { plan: 'STARTER', coupon: reusable.code })).json();
    await payOrder(buyer, r1.orderId, discountedPrice(PLANS.STARTER.priceInr, 20) * 100);
    expect((await checkCoupon(buyer, reusable.code)).json().error).toMatch(/already used/);
    expect((await checkCoupon(other, reusable.code)).statusCode).toBe(200);

    const many = await createCoupon(admin, { oncePerUser: false });
    const m1 = (await checkout(buyer, { plan: 'STARTER', coupon: many.code })).json();
    await payOrder(buyer, m1.orderId, discountedPrice(PLANS.STARTER.priceInr, 20) * 100);
    expect((await checkCoupon(buyer, many.code)).statusCode).toBe(200);
  });

  it('checks without a coupon exactly as before', async () => {
    const buyer = await signup();
    const { orderId } = (await checkout(buyer, { plan: 'STARTER', coupon: '' })).json();
    const order = await prisma.payment.findUniqueOrThrow({ where: { orderId } });
    expect(order).toMatchObject({ amountInr: PLANS.STARTER.priceInr, couponId: null, listPriceInr: null });
  });
});
