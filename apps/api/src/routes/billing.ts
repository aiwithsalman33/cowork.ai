import type { FastifyInstance } from 'fastify';
import { Prisma, type Payment } from '@prisma/client';
import { checkoutSchema, couponCheckSchema } from '@cowork/shared';
import { quoteCoupon, usableCoupon } from '../services/coupons.js';
import { z } from 'zod';
import { allPlansJSON } from '../services/plans.js';
import { authenticate, user } from '../plugins/auth.js';
import { parse } from '../lib/validate.js';
import { badRequest, HttpError, notFound } from '../lib/errors.js';
import { prisma } from '../db/client.js';
import {
  confirmPayment,
  createCheckout,
  dodoConfigured,
  HANDLED_EVENTS,
  PlanNotForSaleError,
  summarizeEvent,
  verifyWebhook,
} from '../billing/dodo.js';
import { CLAIMABLE } from '../billing/apply.js';
import { enqueueBilling } from '../queue/index.js';
import { isPlanActive, limitsFor, messagesThisMonth } from '../services/plan.js';
import { audit } from '../services/audit.js';
import { env } from '../config.js';

export const billingEnabled = () => env.BILLING_ENABLED && dodoConfigured();

/** The coupon from the user's signup link, pre-filled at checkout while anyone may still use it. */
async function signupCouponFor(userId: string) {
  const u = await prisma.user.findUnique({
    where: { id: userId },
    select: { signupCoupon: { select: { code: true } } },
  });
  if (!u?.signupCoupon) return null;
  const found = await usableCoupon(u.signupCoupon.code);
  return 'coupon' in found ? { code: found.coupon.code, percentOff: found.coupon.percentOff } : null;
}

export async function billingRoutes(app: FastifyInstance) {
  app.get('/billing', { preHandler: authenticate }, async (req) => {
    const u = user(req);
    const [messages, channels, skills, events, payments, flows, docs, rows] = await Promise.all([
      messagesThisMonth(u.id),
      req.db.channel.count(),
      req.db.userSkill.count({ where: { enabled: true } }),
      req.db.eventLog.findMany({
        where: { type: { startsWith: 'billing.' } },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
      req.db.payment.findMany({
        where: { status: { not: 'CREATED' } },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
      req.db.flow.count(),
      req.db.knowledgeDocument.count(),
      req.db.productItem.count(),
    ]);
    const limits = limitsFor(u);
    const lim = (n: number) => (Number.isFinite(n) ? n : null);
    return {
      plan: u.plan,
      planActive: isPlanActive(u),
      trialEndsAt: u.trialEndsAt,
      subscriptionStatus: u.subscriptionStatus,
      currentPeriodEnd: u.currentPeriodEnd,
      usage: {
        messages: {
          used: messages,
          limit: Number.isFinite(limits.messagesPerMonth) ? limits.messagesPerMonth : null,
        },
        channels: { used: channels, limit: Number.isFinite(limits.channels) ? limits.channels : null },
        skills: { used: skills, limit: Number.isFinite(limits.skills) ? limits.skills : null },
        flows: { used: flows, limit: lim(limits.flows) },
        documents: { used: docs, limit: lim(limits.knowledgeDocs) },
        productRows: { used: rows, limit: lim(limits.productRows) },
      },
      plans: allPlansJSON(),
      billingEnabled: billingEnabled(),
      history: events,
      payments: payments.map(paymentDTO),
      suggestedCoupon: await signupCouponFor(u.id),
    };
  });

  app.post(
    '/billing/checkout',
    { preHandler: authenticate, config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    async (req) => {
      const { plan, country, coupon: code } = parse(checkoutSchema, req.body);
      const u = user(req);
      if (req.auth?.impersonatorId) throw badRequest('Admins cannot pay while viewing as a user');
      if (!billingEnabled()) {
        throw badRequest('Online payments are not switched on yet. Please contact us to upgrade.');
      }
      // checked here, not trusted from the dialog: a bad code stops the checkout with the reason
      const quote = code ? await quoteCoupon(code, plan, u.id) : null;
      try {
        const order = await createCheckout({
          user: u,
          plan,
          country,
          ...(quote
            ? {
                coupon: {
                  id: quote.coupon.id,
                  code: quote.coupon.code,
                  percentOff: quote.coupon.percentOff,
                  discountedInr: quote.discountedInr,
                },
              }
            : {}),
        });
        await audit(
          u.id,
          'billing.checkout_started',
          { type: 'plan', id: plan },
          {
            orderId: order.orderId,
            provider: 'dodo',
            country,
            ...(quote ? { coupon: quote.coupon.code } : {}),
          },
        );
        return order;
      } catch (err) {
        if (err instanceof PlanNotForSaleError) throw badRequest("This plan can't be bought online yet");
        throw new HttpError(502, 'Could not start the payment. Please try again.', 'PAYMENT_PROVIDER');
      }
    },
  );

  /** Prices a plan with a coupon for the checkout dialog. Limited: codes must not be guessable by trial. */
  app.post(
    '/billing/coupon',
    { preHandler: authenticate, config: { rateLimit: { max: 20, timeWindow: '10 minutes' } } },
    async (req) => {
      const { code, plan } = parse(couponCheckSchema, req.body);
      const q = await quoteCoupon(code, plan, user(req).id);
      return {
        code: q.coupon.code,
        percentOff: q.coupon.percentOff,
        priceInr: q.priceInr,
        discountedInr: q.discountedInr,
      };
    },
  );

  /**
   * The return page polls this. If the order is still open and we know a Dodo payment id (stored, or
   * `payment_id` from the redirect), we ask Dodo; the browser's word alone never changes anything.
   * Safe to repeat: applying is exactly-once.
   */
  app.get('/billing/orders/:orderId', { preHandler: authenticate }, async (req) => {
    const { orderId } = parse(z.object({ orderId: z.string().min(3).max(45) }), req.params);
    const { payment_id } = parse(
      z.object({
        payment_id: z
          .string()
          .regex(/^pay_[A-Za-z0-9]{4,64}$/)
          .optional()
          .catch(undefined),
      }),
      req.query ?? {},
    );
    // tenant-scoped: another user's order is simply not found
    const own = await req.db.payment.findFirst({ where: { orderId } });
    if (!own) throw notFound('Payment not found');
    const candidate = payment_id ?? own.providerPaymentId;
    if (own.provider === 'dodo' && CLAIMABLE.includes(own.status) && candidate && billingEnabled()) {
      try {
        await confirmPayment(orderId, candidate);
      } catch (err) {
        const e = err as { status?: number; message?: string };
        req.log.warn(
          { orderId, status: e.status, err: e.message?.slice(0, 200) },
          'dodo payment check failed',
        );
      }
    }
    const payment = (await req.db.payment.findFirst({ where: { orderId } })) ?? own;
    return { payment: paymentDTO(payment) };
  });
}

export function paymentDTO(p: Payment) {
  return {
    orderId: p.orderId,
    plan: p.plan,
    amountInr: p.amountInr,
    durationDays: p.durationDays,
    status: p.status,
    provider: p.provider,
    providerPaymentId: p.providerPaymentId,
    currency: p.currency,
    amountPaidMinor: p.amountPaidMinor,
    taxMinor: p.taxMinor,
    error: p.error,
    paidAt: p.paidAt,
    refundedAt: p.refundedAt,
    createdAt: p.createdAt,
    couponCode: p.couponCode,
    discountPercent: p.discountPercent,
    listPriceInr: p.listPriceInr,
  };
}

const WEBHOOK_HEADERS = ['webhook-id', 'webhook-timestamp', 'webhook-signature'] as const;

/**
 * Dodo Payments webhooks: not authenticated, verified by Standard Webhooks signature.
 * Records the event (webhook-id is the idempotency key, unique in BillingEvent), hands it to the
 * billing queue and answers 200 at once. Dodo retries anything that isn't 2xx.
 */
export async function dodoWebhookRoutes(app: FastifyInstance) {
  app.post('/dodo', { config: { rateLimit: { max: 300, timeWindow: '1 minute' } } }, async (req, reply) => {
    if (!dodoConfigured()) return reply.code(503).send({ error: 'Payments are not configured' });
    const headers: Record<string, string> = {};
    for (const name of WEBHOOK_HEADERS) {
      const v = req.headers[name];
      if (typeof v !== 'string' || !v) return reply.code(401).send({ error: 'Unauthorized' });
      headers[name] = v;
    }
    if (!req.rawBody) return reply.code(401).send({ error: 'Unauthorized' });
    let event: { type: string; data?: unknown };
    try {
      event = verifyWebhook(req.rawBody.toString('utf8'), headers) as { type: string; data?: unknown };
    } catch {
      return reply.code(401).send({ error: 'Unauthorized' });
    }
    const eventId = headers['webhook-id']!;
    if (!(HANDLED_EVENTS as readonly string[]).includes(event.type)) {
      req.log.info({ eventId, type: event.type }, 'dodo webhook ignored');
      return { ok: true, result: 'ignored' };
    }
    const summary = summarizeEvent(event);
    try {
      await prisma.billingEvent.create({
        data: { eventId, type: event.type, payload: summary as unknown as Prisma.InputJsonValue },
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')
        return { ok: true, result: 'duplicate' };
      throw err;
    }
    req.log.info(
      {
        eventId,
        type: event.type,
        paymentId: summary.paymentId,
        orderId: summary.orderId,
        status: summary.status,
      },
      'dodo webhook received',
    );
    try {
      await enqueueBilling(eventId);
    } catch (err) {
      // not queued (or failed inline): forget it so Dodo's retry is processed instead of skipped
      await prisma.billingEvent.deleteMany({ where: { eventId } });
      const e = err as { status?: number; message?: string };
      req.log.error(
        { eventId, type: event.type, status: e.status, err: e.message?.slice(0, 200) },
        'dodo webhook failed',
      );
      return reply.code(500).send({ error: 'Try again later' });
    }
    return { ok: true, result: 'accepted' };
  });
}
