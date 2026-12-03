import type { FastifyInstance } from 'fastify';
import { contactSchema, couponCodeSchema } from '@cowork/shared';
import { usableCoupon } from '../services/coupons.js';
import { notFound } from '../lib/errors.js';
import { allPlansJSON } from '../services/plans.js';
import { maintenanceOn, READ_ONLY } from '../services/maintenance.js';
import { prisma } from '../db/client.js';
import { parse } from '../lib/validate.js';
import { billingEnabled } from './billing.js';

/** Unauthenticated endpoints used by the marketing site. */
export async function publicRoutes(app: FastifyInstance) {
  /** Live plan details for the pricing section, and whether plans can be bought online. */
  app.get('/plans', async () => ({ plans: allPlansJSON(), billingEnabled: billingEnabled() }));

  /** The signup page shows the discount from an affiliate link. Limited so codes can't be guessed. */
  app.get('/coupons/:code', { config: { rateLimit: { max: 30, timeWindow: '10 minutes' } } }, async (req) => {
    const parsed = couponCodeSchema.safeParse((req.params as { code?: string }).code ?? '');
    const found = parsed.success ? await usableCoupon(parsed.data) : null;
    if (!found || 'reason' in found) throw notFound('Coupon not found');
    return { code: found.coupon.code, percentOff: found.coupon.percentOff, plans: found.coupon.plans };
  });

  /** Shown as a banner in the app while maintenance is on. */
  app.get('/status', async () => ({ readOnly: await maintenanceOn(READ_ONLY) }));

  /** Landing-page contact form. Saved for the admin panel; the browser also opens WhatsApp. */
  app.post(
    '/contact',
    { config: { rateLimit: { max: 5, timeWindow: '10 minutes' } } },
    async (req, reply) => {
      const input = parse(contactSchema, req.body);
      await prisma.contactMessage.create({
        data: {
          name: input.name,
          phone: input.phone,
          email: input.email || null,
          business: input.business || null,
          message: input.message,
          ip: req.ip,
        },
      });
      return reply.code(201).send({ ok: true });
    },
  );
}
