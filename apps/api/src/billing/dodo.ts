/**
 * Dodo Payments: one-time payment per plan period (nothing renews automatically).
 * Checked against docs.dodopayments.com and the `dodopayments` SDK types (2026-12):
 *  - POST /checkouts (checkoutSessions.create) → { session_id: cks_…, checkout_url }; single use, 24 h
 *  - product_cart[].amount (paise) sets the price only for one-time "Pay what you want" products
 *  - UPI shows only for billing country IN + billing_currency INR + upi_intent allowed
 *  - return_url gets ?payment_id=…&status=… appended
 *  - GET /payments/{id} (payments.retrieve): status (succeeded | failed | cancelled | processing | …),
 *    total_amount (smallest unit, tax included), tax, currency, metadata
 *  - webhooks follow Standard Webhooks (webhook-id / webhook-timestamp / webhook-signature,
 *    HMAC-SHA256 of "{id}.{timestamp}.{raw body}" with the whsec_ key, 5-minute tolerance)
 *
 * Never trust the browser: a plan is applied only after payments.retrieve confirms the payment,
 * whether we got here from a verified webhook or from the return page.
 */
import { randomBytes } from 'node:crypto';
import DodoPayments from 'dodopayments';
import type { Plan } from '@prisma/client';
import { env } from '../config.js';
import { prisma } from '../db/client.js';
import { logger } from '../lib/logger.js';
import { billingAdminEmail, sendMail } from '../lib/mailer.js';
import { logEvent } from '../services/audit.js';
import { plan as planDef } from '../services/plans.js';
import { applyPaidOrder, CLAIMABLE } from './apply.js';

export class DodoError extends Error {}
/** The plan has no Dodo product id yet (Admin → Plans). */
export class PlanNotForSaleError extends Error {}

export function dodoConfigured() {
  return !!(env.DODO_PAYMENTS_API_KEY && env.DODO_PAYMENTS_WEBHOOK_KEY);
}

let client: DodoPayments | null = null;

export function dodo(): DodoPayments {
  if (!dodoConfigured()) throw new DodoError('Dodo Payments is not configured');
  client ??= new DodoPayments({
    bearerToken: env.DODO_PAYMENTS_API_KEY!,
    webhookKey: env.DODO_PAYMENTS_WEBHOOK_KEY!,
    environment: env.DODO_PAYMENTS_ENVIRONMENT,
    timeout: 20_000,
    maxRetries: 1,
    // the SDK's own logging could print request/response details; we log ids only
    logLevel: 'off',
    // resolved per call so the global fetch can be stubbed in tests
    fetch: (input, init) => globalThis.fetch(input, init),
  });
  return client;
}

export const newOrderId = () => `cw_${Date.now().toString(36)}_${randomBytes(4).toString('hex')}`;

const returnUrl = (orderId: string) =>
  `${env.WEB_ORIGIN}${env.DODO_PAYMENTS_RETURN_PATH}?order=${encodeURIComponent(orderId)}`;

/** Creates our Payment and a single-use Dodo checkout session; the browser is sent to checkoutUrl. */
export async function createCheckout(opts: {
  user: { id: string; name: string; email: string };
  plan: Exclude<Plan, 'TRIAL'>;
  country: string;
  /** an affiliate coupon already checked by quoteCoupon */
  coupon?: { id: string; code: string; percentOff: number; discountedInr: number };
}) {
  const p = planDef(opts.plan);
  if (!p.dodoProductId) throw new PlanNotForSaleError("This plan can't be bought online yet");
  if (p.priceInr < 1) throw new PlanNotForSaleError("This plan can't be bought online yet");
  // what we charge (before tax); confirmPayment later checks Dodo's amount against this
  const amountInr = opts.coupon ? opts.coupon.discountedInr : p.priceInr;
  const orderId = newOrderId();
  await prisma.payment.create({
    data: {
      userId: opts.user.id,
      orderId,
      plan: opts.plan,
      amountInr,
      durationDays: p.durationDays,
      status: 'CREATED',
      provider: 'dodo',
      currency: 'INR',
      ...(opts.coupon
        ? {
            couponId: opts.coupon.id,
            couponCode: opts.coupon.code,
            discountPercent: opts.coupon.percentOff,
            listPriceInr: p.priceInr,
          }
        : {}),
    },
  });
  const india = opts.country === 'IN';
  type CreateParams = Parameters<DodoPayments['checkoutSessions']['create']>[0];
  const body: CreateParams = {
    product_cart: [{ product_id: p.dodoProductId, quantity: 1, amount: amountInr * 100 }],
    customer: { email: opts.user.email, name: opts.user.name.slice(0, 100) },
    billing_address: { country: opts.country as NonNullable<CreateParams['billing_address']>['country'] },
    ...(india
      ? {
          billing_currency: 'INR' as const,
          allowed_payment_method_types: ['upi_intent', 'upi_collect', 'credit', 'debit'],
        }
      : {}),
    return_url: returnUrl(orderId),
    cancel_url: `${returnUrl(orderId)}&cancelled=1`,
    metadata: {
      orderId,
      userId: opts.user.id,
      plan: opts.plan,
      ...(opts.coupon ? { coupon: opts.coupon.code } : {}),
    },
    feature_flags: {
      allow_discount_code: false,
      redirect_immediately: true,
      allow_currency_selection: false,
    },
  };
  try {
    const session = await dodo().checkoutSessions.create(body);
    if (!session.checkout_url) throw new DodoError('Dodo did not return a checkout URL');
    await prisma.payment.update({ where: { orderId }, data: { checkoutSessionId: session.session_id } });
    logger.info({ orderId, checkoutSessionId: session.session_id }, 'dodo checkout created');
    return { orderId, checkoutUrl: session.checkout_url };
  } catch (err) {
    await prisma.payment.update({
      where: { orderId },
      data: { status: 'FAILED', error: 'Could not start the payment' },
    });
    // status + message only: never the request (customer details) or the key
    const e = err as { status?: number; message?: string };
    logger.error({ orderId, status: e.status, err: e.message?.slice(0, 300) }, 'dodo checkout failed');
    throw new DodoError('Could not start the payment');
  }
}

export type ConfirmResult =
  'processed' | 'duplicate' | 'unknown_order' | 'mismatch' | 'pending' | 'failed' | 'review';

/**
 * Asks Dodo for the payment and applies the plan if it really succeeded for this order, this user,
 * in the expected currency and for at least the expected (pre-tax) amount. Otherwise:
 *  - not ours (metadata.orderId differs): ignored, nothing changes
 *  - failed / cancelled: the order is marked so (if still open)
 *  - still processing: we remember the payment id and wait for the webhook or the next poll
 *  - succeeded but user / currency / amount don't match: REVIEW, no plan change, admin is told
 */
export async function confirmPayment(orderId: string, providerPaymentId: string): Promise<ConfirmResult> {
  const payment = await prisma.payment.findUnique({ where: { orderId } });
  if (!payment || payment.provider !== 'dodo') return 'unknown_order';
  if (!CLAIMABLE.includes(payment.status)) return 'duplicate';

  const p = await dodo().payments.retrieve(providerPaymentId);
  const meta = (p.metadata ?? {}) as Record<string, string | undefined>;
  if (meta.orderId !== orderId) {
    logger.warn({ orderId, paymentId: p.payment_id }, 'dodo payment belongs to another order; ignored');
    return 'mismatch';
  }
  const details = {
    providerPaymentId: p.payment_id,
    amountPaidMinor: p.total_amount,
    taxMinor: p.tax ?? null,
  };

  if (p.status !== 'succeeded') {
    if (p.status === 'failed' || p.status === 'cancelled') {
      await prisma.payment.updateMany({
        where: { orderId, status: 'CREATED' },
        data: {
          status: p.status === 'failed' ? 'FAILED' : 'CANCELLED',
          error: (p.error_message ?? (p.status === 'failed' ? 'Payment failed' : 'Payment cancelled')).slice(
            0,
            200,
          ),
          providerPaymentId: p.payment_id,
        },
      });
      logger.info({ orderId, paymentId: p.payment_id, status: p.status }, 'dodo payment not completed');
      return 'failed';
    }
    await prisma.payment.updateMany({
      where: { orderId, status: 'CREATED' },
      data: { providerPaymentId: p.payment_id },
    });
    return 'pending';
  }

  const problems: string[] = [];
  if (meta.userId !== payment.userId) problems.push('user');
  if (String(p.currency).toUpperCase() !== payment.currency.toUpperCase()) problems.push('currency');
  // total_amount includes tax; the product price (what we set) is the part before tax
  const preTax = p.total_amount - (p.tax ?? 0);
  if (preTax < payment.amountInr * 100) problems.push('amount');

  if (problems.length) {
    const claimed = await prisma.payment.updateMany({
      where: { orderId, status: { in: CLAIMABLE } },
      data: {
        status: 'REVIEW',
        error: `Needs review: ${problems.join(', ')} did not match`,
        ...details,
      },
    });
    if (claimed.count === 0) return 'duplicate';
    logger.error(
      { orderId, paymentId: p.payment_id, status: p.status, problems },
      'dodo payment needs review',
    );
    await logEvent(
      payment.userId,
      'ERROR',
      'billing.review',
      `A payment for order ${orderId} is being checked by our team (${problems.join(', ')} did not match). Your plan has not changed yet.`,
      { orderId, paymentId: p.payment_id, problems },
    );
    await notifyAdmin(
      `Payment needs review: ${orderId}`,
      [
        `Order ${orderId} (${payment.plan}, expected ₹${payment.amountInr} ${payment.currency})`,
        `Dodo payment ${p.payment_id}: ${p.currency} ${(p.total_amount / 100).toFixed(2)} incl. tax ${((p.tax ?? 0) / 100).toFixed(2)}`,
        `Did not match: ${problems.join(', ')}. The plan was not changed.`,
      ],
      payment.userId,
    );
    return 'review';
  }

  const applied = await applyPaidOrder(orderId, details);
  logger.info(
    { orderId, paymentId: p.payment_id, status: p.status, result: applied },
    'dodo payment confirmed',
  );
  return applied;
}

async function notifyAdmin(subject: string, lines: string[], userId?: string | null) {
  if (!env.ADMIN_EMAIL) return;
  const url = userId ? `${env.WEB_ORIGIN}/admin/users/${userId}` : `${env.WEB_ORIGIN}/admin/users`;
  await sendMail(billingAdminEmail(env.ADMIN_EMAIL, subject, lines, url)).catch((err) =>
    logger.warn({ err: (err as Error).message }, 'billing admin email failed'),
  );
}

// ---------------- Webhooks ----------------

/** The only parts of an event we keep (BillingEvent.payload): ids, type, status, amounts. */
export interface DodoEventSummary {
  type: string;
  paymentId?: string;
  orderId?: string;
  status?: string;
  reason?: string;
  refundId?: string;
  disputeId?: string;
  amountMinor?: number;
  currency?: string;
  partial?: boolean;
}

export const HANDLED_EVENTS = [
  'payment.succeeded',
  'payment.failed',
  'payment.cancelled',
  'refund.succeeded',
  'dispute.opened',
] as const;

/**
 * Verifies a Standard Webhooks signature with the whsec_ key (throws if missing, wrong or older than
 * 5 minutes) and returns the parsed event. `headers` must always be passed: the SDK skips
 * verification when it is undefined.
 */
export function verifyWebhook(rawBody: string, headers: Record<string, string>) {
  return dodo().webhooks.unwrap(rawBody, { headers });
}

export function summarizeEvent(event: { type: string; data?: unknown }): DodoEventSummary {
  const d = (event.data ?? {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === 'string' ? v : undefined);
  const num = (v: unknown) =>
    typeof v === 'number' ? v : typeof v === 'string' && v ? Number(v) : undefined;
  const meta = (d.metadata ?? {}) as Record<string, unknown>;
  const base: DodoEventSummary = { type: event.type, paymentId: str(d.payment_id) };
  if (event.type.startsWith('payment.'))
    return {
      ...base,
      orderId: str(meta.orderId),
      status: str(d.status),
      reason: str(d.error_message)?.slice(0, 200),
    };
  if (event.type.startsWith('refund.'))
    return {
      ...base,
      refundId: str(d.refund_id),
      amountMinor: num(d.amount),
      currency: str(d.currency),
      partial: d.is_partial === true,
    };
  if (event.type.startsWith('dispute.'))
    return { ...base, disputeId: str(d.dispute_id), amountMinor: num(d.amount), currency: str(d.currency) };
  return { type: event.type };
}

/** Finds our order for a Dodo payment id (stored id first, else the payment's metadata). */
async function findByPaymentId(paymentId: string) {
  const known = await prisma.payment.findFirst({ where: { provider: 'dodo', providerPaymentId: paymentId } });
  if (known) return known;
  // a payment Dodo doesn't know (404) is not ours: don't make Dodo retry the webhook for days
  const p = await dodo()
    .payments.retrieve(paymentId)
    .catch((err: { status?: number }) => (err?.status === 404 ? null : Promise.reject(err)));
  if (!p) return null;
  const orderId = (p.metadata as Record<string, string | undefined> | undefined)?.orderId;
  return orderId ? prisma.payment.findFirst({ where: { orderId, provider: 'dodo' } }) : null;
}

const money = (minor?: number, currency = 'INR') =>
  minor === undefined || Number.isNaN(minor) ? '' : `${currency} ${(minor / 100).toFixed(2)}`;

/** Processes one recorded webhook event (from the billing queue, or inline without a queue). */
export async function processEvent(eventId: string): Promise<string> {
  const row = await prisma.billingEvent.findUnique({ where: { eventId } });
  if (!row) return 'unknown_event';
  const e = row.payload as unknown as DodoEventSummary;
  const log = { eventId, type: e.type, paymentId: e.paymentId, orderId: e.orderId };

  switch (e.type) {
    case 'payment.succeeded': {
      if (!e.orderId || !e.paymentId) {
        logger.warn(log, 'dodo payment without our order id; ignored');
        return 'ignored';
      }
      const result = await confirmPayment(e.orderId, e.paymentId);
      await linkUser(eventId, e.orderId);
      return result;
    }
    case 'payment.failed':
    case 'payment.cancelled': {
      if (!e.orderId) return 'ignored';
      const status = e.type === 'payment.failed' ? 'FAILED' : 'CANCELLED';
      await prisma.payment.updateMany({
        where: { orderId: e.orderId, provider: 'dodo', status: 'CREATED' },
        data: {
          status,
          error: e.reason ?? (status === 'FAILED' ? 'Payment failed' : 'Payment cancelled'),
          ...(e.paymentId ? { providerPaymentId: e.paymentId } : {}),
        },
      });
      await linkUser(eventId, e.orderId);
      logger.info({ ...log, status }, 'dodo payment not completed');
      return status.toLowerCase();
    }
    case 'refund.succeeded': {
      if (!e.paymentId) return 'ignored';
      const payment = await findByPaymentId(e.paymentId);
      if (!payment) {
        logger.warn(log, 'dodo refund for an unknown payment');
        return 'unknown_order';
      }
      await prisma.payment.update({
        where: { id: payment.id },
        data: {
          status: 'REFUNDED',
          refundedAt: new Date(),
          ...(e.partial ? { error: `Partial refund: ${money(e.amountMinor, e.currency)}` } : {}),
        },
      });
      await linkUser(eventId, payment.orderId);
      const what = `${e.partial ? 'A partial refund' : 'A refund'}${e.amountMinor !== undefined ? ` of ${money(e.amountMinor, e.currency)}` : ''}`;
      await logEvent(
        payment.userId,
        'WARN',
        'billing.refunded',
        `${what} was issued for order ${payment.orderId} (${planDef(payment.plan).name}).`,
        { orderId: payment.orderId, refundId: e.refundId },
      );
      // no automatic downgrade: the admin decides in Admin → Users
      await notifyAdmin(
        `Refund issued: ${payment.orderId}`,
        [
          `${what} was issued in Dodo Payments for order ${payment.orderId} (${payment.plan}).`,
          `Refund ${e.refundId ?? '—'}, payment ${e.paymentId}.`,
          'The plan was NOT changed automatically. Change it in Admin → Users if needed.',
        ],
        payment.userId,
      );
      logger.warn({ ...log, orderId: payment.orderId, status: 'REFUNDED' }, 'dodo refund applied');
      return 'refunded';
    }
    case 'dispute.opened': {
      const payment = e.paymentId ? await findByPaymentId(e.paymentId).catch(() => null) : null;
      if (payment) await linkUser(eventId, payment.orderId);
      await logEvent(
        payment?.userId ?? null,
        'ERROR',
        'billing.dispute',
        `A payment dispute was opened${payment ? ` for order ${payment.orderId}` : ''}.`,
        { orderId: payment?.orderId, disputeId: e.disputeId, paymentId: e.paymentId },
      );
      await notifyAdmin(
        `Dispute opened${payment ? `: ${payment.orderId}` : ''}`,
        [
          `A dispute (${e.disputeId ?? '—'}) was opened for Dodo payment ${e.paymentId ?? '—'}${e.amountMinor !== undefined ? ` (${money(e.amountMinor, e.currency)})` : ''}.`,
          'Respond in the Dodo Payments dashboard within the deadline shown there.',
        ],
        payment?.userId,
      );
      logger.error({ ...log, orderId: payment?.orderId }, 'dodo dispute opened');
      return 'dispute';
    }
    default:
      return 'ignored';
  }
}

async function linkUser(eventId: string, orderId: string) {
  const p = await prisma.payment.findUnique({ where: { orderId }, select: { userId: true } });
  if (p) await prisma.billingEvent.update({ where: { eventId }, data: { userId: p.userId } });
}

// ---------------- Housekeeping ----------------

let lastSweep = 0;

/**
 * Checkouts nobody completed (Dodo sessions expire after 24 h) are marked FAILED. Called from the
 * minute tick; runs at most once a day unless forced. Rows from the previous provider are left alone.
 */
export async function expireStaleCheckouts(now = new Date(), force = false) {
  if (!force && now.getTime() - lastSweep < 86_400_000) return 0;
  lastSweep = now.getTime();
  const { count } = await prisma.payment.updateMany({
    where: {
      provider: 'dodo',
      status: 'CREATED',
      providerPaymentId: null,
      createdAt: { lt: new Date(now.getTime() - 86_400_000) },
    },
    data: { status: 'FAILED', error: 'Checkout expired' },
  });
  if (count) logger.info({ count }, 'expired unfinished checkouts');
  return count;
}
