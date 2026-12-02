/**
 * Gives the user the plan for a confirmed payment, exactly once.
 *
 * Callers must have confirmed the payment with the provider first (never from the browser).
 * The claim is a single guarded UPDATE (status in `claimFrom` → PAID) inside the transaction that
 * also changes the user, so a webhook and a return-page poll racing each other apply it once.
 */
import { prisma } from '../db/client.js';
import { audit, logEvent } from '../services/audit.js';
import { plan as planDef } from '../services/plans.js';

/**
 * Statuses a confirmed payment may still be applied from. FAILED / CANCELLED are included because
 * a customer can retry inside the same checkout (one failed attempt, then a successful one), events
 * can arrive out of order, and the daily expiry sweep may have marked a slow checkout FAILED: a real,
 * confirmed charge must never be lost. PAID / REFUNDED / REVIEW are never re-applied here.
 */
export const CLAIMABLE = ['CREATED', 'FAILED', 'CANCELLED'];

export interface PaidDetails {
  providerPaymentId?: string | null;
  /** what the provider charged, smallest unit, tax included */
  amountPaidMinor?: number | null;
  taxMinor?: number | null;
  /** statuses to claim from (default CLAIMABLE; the admin review flow uses ['REVIEW']) */
  claimFrom?: string[];
  /** admin who applied it (review flow); null for automatic confirmation */
  actorId?: string | null;
}

export type ApplyResult = 'processed' | 'duplicate' | 'unknown_order';

/**
 * Marks the payment PAID and gives the user the plan. Paying again for the plan they already have
 * (while it is active) adds the days on top of the current end; a different plan starts today.
 */
export async function applyPaidOrder(orderId: string, details: PaidDetails = {}): Promise<ApplyResult> {
  const payment = await prisma.payment.findUnique({ where: { orderId } });
  if (!payment) return 'unknown_order';
  const claimFrom = details.claimFrom ?? CLAIMABLE;
  const result = await prisma.$transaction(async (tx) => {
    const claimed = await tx.payment.updateMany({
      where: { orderId, status: { in: claimFrom } },
      data: {
        status: 'PAID',
        paidAt: new Date(),
        error: null,
        ...(details.providerPaymentId ? { providerPaymentId: details.providerPaymentId } : {}),
        ...(details.amountPaidMinor != null ? { amountPaidMinor: details.amountPaidMinor } : {}),
        ...(details.taxMinor != null ? { taxMinor: details.taxMinor } : {}),
      },
    });
    if (claimed.count === 0) return 'duplicate' as const;
    const u = await tx.user.findUniqueOrThrow({ where: { id: payment.userId } });
    const now = new Date();
    const from =
      u.plan === payment.plan && u.currentPeriodEnd && u.currentPeriodEnd > now ? u.currentPeriodEnd : now;
    const until = new Date(from.getTime() + payment.durationDays * 86_400_000);
    await tx.user.update({
      where: { id: u.id },
      data: { plan: payment.plan, currentPeriodEnd: until, subscriptionStatus: 'paid' },
    });
    return until;
  });
  if (result === 'duplicate') return 'duplicate';
  const name = planDef(payment.plan).name;
  await logEvent(
    payment.userId,
    'INFO',
    'billing.paid',
    `Payment of ₹${payment.amountInr} received — ${name} plan active until ${result.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}`,
    { orderId, provider: payment.provider },
  );
  await audit(
    details.actorId ?? null,
    details.actorId ? 'billing.review_applied' : 'billing.paid',
    { type: 'payment', id: orderId },
    {
      userId: payment.userId,
      plan: payment.plan,
      amountInr: payment.amountInr,
      provider: payment.provider,
      providerPaymentId: details.providerPaymentId ?? payment.providerPaymentId,
      periodEnd: result.toISOString(),
    },
  );
  return 'processed';
}
