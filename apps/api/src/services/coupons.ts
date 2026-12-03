/**
 * Affiliate coupons: a percentage off a paid plan, shared through a signup or login link.
 * The server always re-checks a coupon at checkout; the browser only suggests a code.
 */
import { randomBytes } from 'node:crypto';
import type { Coupon, Plan } from '@prisma/client';
import { discountedPrice } from '@cowork/shared';
import { env } from '../config.js';
import { prisma } from '../db/client.js';
import { badRequest } from '../lib/errors.js';
import { plan as planDef } from './plans.js';

/** Paid orders that used the coupon. */
export const redemptions = (couponId: string) =>
  prisma.payment.count({ where: { couponId, status: 'PAID' } });

/** A readable random code such as "CW-7K3QX9". */
export function generateCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = randomBytes(6);
  return `CW-${[...bytes].map((b) => alphabet[b % alphabet.length]).join('')}`;
}

/** Shareable links: new people sign up, existing customers sign in and land on Billing. */
export function couponLinks(c: Pick<Coupon, 'code' | 'affiliateName'>) {
  const source =
    c.affiliateName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'affiliate';
  const q = (extra: Record<string, string>) =>
    new URLSearchParams({
      ...extra,
      coupon: c.code,
      utm_source: source,
      utm_medium: 'affiliate',
      utm_campaign: c.code.toLowerCase(),
    }).toString();
  return {
    signup: `${env.WEB_ORIGIN}/signup?${q({})}`,
    login: `${env.WEB_ORIGIN}/login?${q({ next: '/billing' })}`,
  };
}

/** The coupon if anyone may still use it (active, not expired, not used up); else why not. */
export async function usableCoupon(code: string): Promise<{ coupon: Coupon } | { reason: string }> {
  const coupon = await prisma.coupon.findUnique({ where: { code: code.trim().toUpperCase() } });
  if (!coupon || !coupon.active) return { reason: "This coupon code isn't valid." };
  if (coupon.expiresAt && coupon.expiresAt <= new Date()) return { reason: 'This coupon has expired.' };
  if (coupon.maxRedemptions !== null && (await redemptions(coupon.id)) >= coupon.maxRedemptions)
    return { reason: 'This coupon has been fully used.' };
  return { coupon };
}

export interface CouponQuote {
  coupon: Coupon;
  priceInr: number;
  discountedInr: number;
}

/**
 * Checks a coupon for this user and plan and prices the order. Throws 400 with a reason the
 * customer can read (invalid, expired, used up, wrong plan, already used by this user).
 */
export async function quoteCoupon(
  code: string,
  plan: Exclude<Plan, 'TRIAL'>,
  userId: string,
): Promise<CouponQuote> {
  const found = await usableCoupon(code);
  if ('reason' in found) throw badRequest(found.reason);
  const { coupon } = found;
  const p = planDef(plan);
  if (coupon.plans.length && !coupon.plans.includes(plan))
    throw badRequest(`This coupon doesn't apply to the ${p.name} plan.`);
  if (
    coupon.oncePerUser &&
    (await prisma.payment.count({ where: { couponId: coupon.id, userId, status: 'PAID' } })) > 0
  )
    throw badRequest("You've already used this coupon.");
  return { coupon, priceInr: p.priceInr, discountedInr: discountedPrice(p.priceInr, coupon.percentOff) };
}
