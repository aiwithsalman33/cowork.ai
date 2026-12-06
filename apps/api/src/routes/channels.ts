import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { telegramChannelSchema, whatsappCloudChannelSchema, whatsappQrChannelSchema } from '@cowork/shared';
import { env } from '../config.js';
import { authenticate, user } from '../plugins/auth.js';
import { parse } from '../lib/validate.js';
import { badRequest, forbidden, notFound } from '../lib/errors.js';
import { encryptJson, randomToken } from '../lib/crypto.js';
import { assertCanAddChannel } from '../services/plan.js';
import { isFlagEnabled } from '../services/flags.js';
import { logEvent } from '../services/audit.js';
import { toChannelDTO, webhookUrlFor } from '../services/dto.js';
import * as telegram from '../channels/telegram.js';
import * as cloud from '../channels/whatsapp-cloud.js';
import * as baileys from '../channels/baileys.js';
import { cloudConfig, telegramToken } from '../channels/index.js';

const idParam = z.object({ id: z.string().min(1) });

export async function channelRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticate);

  app.get('/channels', async (req) => {
    const channels = await req.db.channel.findMany({ orderBy: { createdAt: 'asc' } });
    return { channels: channels.map(toChannelDTO), baileysEnabled: env.BAILEYS_ENABLED };
  });

  app.post(
    '/channels/telegram',
    { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const { botToken } = parse(telegramChannelSchema, req.body);
      const u = user(req);
      await assertCanAddChannel(u, 'TELEGRAM');
      let bot: Awaited<ReturnType<typeof telegram.getMe>>;
      try {
        bot = await telegram.getMe(botToken);
      } catch {
        throw badRequest('Telegram rejected this bot token. Copy it again from @BotFather.');
      }
      const secret = randomToken(32);
      const channel = await req.db.channel.create({
        data: {
          type: 'TELEGRAM',
          name: `@${bot.username}`,
          externalId: `@${bot.username}`,
          encryptedConfig: encryptJson({ botToken }),
          webhookSecret: secret,
          status: 'CONNECTING',
        } as never,
      });
      try {
        await telegram.setWebhook(botToken, webhookUrlFor(channel)!, secret);
        const updated = await req.db.channel.update({
          where: { id: channel.id },
          data: { status: 'CONNECTED', connectedAt: new Date(), lastError: null },
        });
        await logEvent(u.id, 'INFO', 'channel.connected', `Telegram bot @${bot.username} connected`);
        return reply.code(201).send({ channel: toChannelDTO(updated) });
      } catch (err) {
        const msg = `Telegram webhook failed: ${(err as Error).message}. Telegram requires PUBLIC_API_URL to be a public HTTPS URL.`;
        const updated = await req.db.channel.update({
          where: { id: channel.id },
          data: { status: 'ERROR', lastError: msg },
        });
        await logEvent(u.id, 'ERROR', 'channel.error', msg);
        return reply.code(201).send({ channel: toChannelDTO(updated) });
      }
    },
  );

  app.post(
    '/channels/whatsapp-qr',
    { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const { name } = parse(whatsappQrChannelSchema, req.body);
      const u = user(req);
      if (!env.BAILEYS_ENABLED || !(await isFlagEnabled('whatsapp_qr', u.id))) {
        throw forbidden('QR connection is disabled on this server. Use the WhatsApp Business API instead.');
      }
      await assertCanAddChannel(u, 'WHATSAPP_QR');
      const channel = await req.db.channel.create({
        data: {
          type: 'WHATSAPP_QR',
          name: name || 'WhatsApp',
          webhookSecret: randomToken(16),
          status: 'CONNECTING',
        } as never,
      });
      await baileys.startSession(channel.id, u.id);
      return reply.code(201).send({ channel: toChannelDTO(channel) });
    },
  );

  /** Polled by the UI while waiting for the QR scan. */
  app.get('/channels/:id/qr', async (req) => {
    const { id } = parse(idParam, req.params);
    const channel = await req.db.channel.findFirst({ where: { id, type: 'WHATSAPP_QR' } });
    if (!channel) throw notFound('Channel not found');
    const state = baileys.getSessionState(id);
    return {
      status: channel.status,
      qr: channel.status === 'QR' ? state.qr : null,
      phone: channel.externalId,
      lastError: channel.lastError,
    };
  });

  app.post(
    '/channels/whatsapp-cloud',
    { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const input = parse(whatsappCloudChannelSchema, req.body);
      const u = user(req);
      await assertCanAddChannel(u, 'WHATSAPP_CLOUD');
      let info: Awaited<ReturnType<typeof cloud.verifyCredentials>>;
      try {
        info = await cloud.verifyCredentials(input);
      } catch (err) {
        throw badRequest(`Meta rejected these credentials: ${(err as Error).message}`);
      }
      // Without this subscription Meta never sends customer messages to our webhook,
      // so customers who message the number first would get no reply.
      try {
        await cloud.subscribeApp(input);
      } catch (err) {
        // Find the account that really owns this phone number among everything the token can see.
        const token = await cloud.inspectToken(input).catch(() => null);
        const { owner, seen } = await cloud
          .findWabaForPhone(input, token)
          .catch(() => ({ owner: null, seen: [] }));
        let fixed = false;
        if (owner && owner.id !== input.businessAccountId) {
          try {
            await cloud.subscribeApp({ ...input, businessAccountId: owner.id });
            input.businessAccountId = owner.id;
            fixed = true;
          } catch {
            /* explained below */
          }
        }
        if (!fixed) {
          const meta = (err as Error).message;
          const reason = owner
            ? owner.id === input.businessAccountId
              ? `The token can see WhatsApp Business Account ${owner.id}${owner.name ? ` (${owner.name})` : ''} and its phone number, but is not allowed to manage it. In Business Settings → System users → your system user → Assigned assets, give this WhatsApp account “Full control” (not just “Partial”), then generate a new token.`
              : `Your phone number belongs to WhatsApp Business Account ${owner.id}${owner.name ? ` (${owner.name})` : ''}, but the token can't manage it. Give the system user Full control of that account and generate a new token.`
            : seen.length
              ? `Phone number ${input.phoneNumberId} is not in WhatsApp Business Account ${input.businessAccountId}. This token can see: ${seen.map((w) => `${w.id}${w.name ? ` (${w.name})` : ''}`).join(', ')}. Check the Phone number ID and the account on Meta → WhatsApp → API Setup.`
              : token && !token.valid
                ? 'Meta says this access token is not valid (expired or revoked). Generate a new one.'
                : `This token cannot see WhatsApp Business Account ${input.businessAccountId} at all. Usually the token was made for a different app or business, or the system user has no access to the WhatsApp account. Generate the token in the same business that owns the number, for the app shown on WhatsApp → API Setup, with the WhatsApp account assigned to the system user.`;
          throw badRequest(`Meta did not let us receive messages: ${reason}`, {
            meta,
            tokenScopes: token?.scopes ?? null,
            tokenApp: token?.appId ?? null,
            tokenType: token?.type ?? null,
            tokenExpires: token?.expiresAt ? new Date(token.expiresAt * 1000).toISOString() : 'never',
            accountsTheTokenCanSee: seen,
          });
        }
      }
      const display = info.display_phone_number ?? input.displayPhone ?? input.phoneNumberId;
      const channel = await req.db.channel.create({
        data: {
          type: 'WHATSAPP_CLOUD',
          name: info.verified_name ?? 'WhatsApp Business',
          externalId: display,
          encryptedConfig: encryptJson({ ...input, displayPhone: display }),
          webhookSecret: randomToken(24), // used as the webhook verify token
          status: 'CONNECTING',
        } as never,
      });
      await logEvent(
        u.id,
        'INFO',
        'channel.created',
        `WhatsApp Business API number ${display} added — finish webhook setup in Meta`,
      );
      return reply.code(201).send({ channel: toChannelDTO(channel) });
    },
  );

  /** Turn AI replies on/off for one channel (messages are still saved to Conversations). */
  app.patch('/channels/:id', async (req) => {
    const { id } = parse(idParam, req.params);
    const { aiEnabled } = parse(z.object({ aiEnabled: z.boolean() }), req.body);
    const u = user(req);
    const channel = await req.db.channel.findFirst({ where: { id } });
    if (!channel) throw notFound('Channel not found');
    const updated = await req.db.channel.update({ where: { id }, data: { aiEnabled } });
    await logEvent(
      u.id,
      'INFO',
      'channel.ai_toggled',
      `AI replies ${aiEnabled ? 'on' : 'off'} for ${channel.name}`,
    );
    return { channel: toChannelDTO(updated) };
  });

  app.post('/channels/:id/reconnect', async (req) => {
    const { id } = parse(idParam, req.params);
    const u = user(req);
    const channel = await req.db.channel.findFirst({ where: { id } });
    if (!channel) throw notFound('Channel not found');
    if (channel.type === 'WHATSAPP_QR') {
      await baileys.startSession(channel.id, u.id);
    } else if (channel.type === 'WHATSAPP_CLOUD') {
      // re-check the token and re-subscribe the app so customer messages are delivered again
      try {
        const cfg = cloudConfig(channel);
        await cloud.verifyCredentials(cfg);
        if (!cfg.businessAccountId)
          throw new Error('Add the WhatsApp Business Account ID (remove and add the number again)');
        await cloud.subscribeApp(cfg);
        await req.db.channel.update({
          where: { id },
          data: { lastError: null, ...(channel.connectedAt ? { status: 'CONNECTED' } : {}) },
        });
      } catch (err) {
        await req.db.channel.update({
          where: { id },
          data: { status: 'ERROR', lastError: (err as Error).message },
        });
      }
    } else if (channel.type === 'TELEGRAM') {
      try {
        await telegram.setWebhook(telegramToken(channel), webhookUrlFor(channel)!, channel.webhookSecret);
        await req.db.channel.update({
          where: { id },
          data: { status: 'CONNECTED', lastError: null, connectedAt: new Date() },
        });
      } catch (err) {
        await req.db.channel.update({
          where: { id },
          data: { status: 'ERROR', lastError: (err as Error).message },
        });
      }
    }
    const updated = await req.db.channel.findFirstOrThrow({ where: { id } });
    return { channel: toChannelDTO(updated) };
  });

  app.delete('/channels/:id', async (req) => {
    const { id } = parse(idParam, req.params);
    const u = user(req);
    const channel = await req.db.channel.findFirst({ where: { id } });
    if (!channel) throw notFound('Channel not found');
    if (channel.type === 'TELEGRAM') await telegram.deleteWebhook(telegramToken(channel)).catch(() => null);
    if (channel.type === 'WHATSAPP_QR') await baileys.logoutSession(channel.id, u.id);
    await req.db.channel.delete({ where: { id } });
    await logEvent(u.id, 'INFO', 'channel.removed', `${channel.name} disconnected`);
    return { ok: true };
  });
}
