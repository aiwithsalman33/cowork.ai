import type { FastifyInstance } from 'fastify';
import { audioOf } from '../services/voice.js';
import type { Message, Prisma } from '@prisma/client';
import { z } from 'zod';
import type { MessageDTO } from '@cowork/shared';
import {
  appointmentUpdateSchema,
  contactUpdateSchema,
  normalizePhone,
  paginationSchema,
} from '@cowork/shared';
import { authenticate, user } from '../plugins/auth.js';
import { parse } from '../lib/validate.js';
import { badRequest, notFound, paymentRequired } from '../lib/errors.js';
import { conversationListSelect, toConversationDTO } from '../services/dto.js';
import { openCloudConversation, sendOwnerReply, sendOwnerTemplate } from '../services/pipeline.js';
import { plan } from '../services/plans.js';
import { conversationFlowState } from '../services/flow-panel.js';

const idParam = z.object({ id: z.string().min(1) });
const threadQuerySchema = z
  .object({
    after: z.string().min(1).max(64).optional(),
    before: z.string().min(1).max(64).optional(),
    limit: z.coerce.number().int().min(1).max(300).optional(),
  })
  .refine((q) => !(q.after && q.before), { message: 'Use after or before, not both' });

/** The conversation row as the open chat needs it: no channel credentials (F5/B6). */
const threadConversationSelect = {
  ...conversationListSelect,
  summary: true,
  contactId: true,
  aiPausedUntil: true,
  contact: {
    select: {
      ...conversationListSelect.contact.select,
      profile: true,
      summary: true,
      firstSeenAt: true,
    },
  },
} satisfies Prisma.ConversationSelect;

function toMessageDTO(m: Message): MessageDTO {
  return {
    id: m.id,
    direction: m.direction,
    role: m.role,
    content: m.content,
    status: m.status,
    error: m.direction === 'OUT' ? m.error : null,
    createdAt: m.createdAt.toISOString(),
    toolCalls: (m.toolCalls as { name: string; ok: boolean }[] | null) ?? null,
    flow: !!m.flowRunId,
    voice: audioOf(m.media)?.status ?? null,
  };
}

/** Conversations, appointments, leads, learning (memory) and logs for the tenant. */
export async function inboxRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticate);

  // ---------------- Conversations ----------------
  app.get('/conversations', async (req) => {
    const q = parse(
      z.object({
        channel: z.enum(['ALL', 'TELEGRAM', 'WHATSAPP']).default('ALL'),
        search: z.string().trim().max(100).optional(),
        cursor: z.string().optional(),
      }),
      req.query,
    );
    const rows = await req.db.conversation.findMany({
      where: {
        ...(q.channel === 'TELEGRAM' ? { channel: { type: 'TELEGRAM' } } : {}),
        ...(q.channel === 'WHATSAPP' ? { channel: { type: { in: ['WHATSAPP_QR', 'WHATSAPP_CLOUD'] } } } : {}),
        ...(q.search
          ? {
              OR: [
                { contact: { name: { contains: q.search, mode: 'insensitive' } } },
                { contact: { phone: { contains: q.search } } },
                { lastMessage: { contains: q.search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      select: conversationListSelect,
      orderBy: { lastMessageAt: 'desc' },
      take: 40,
      ...(q.cursor ? { skip: 1, cursor: { id: q.cursor } } : {}),
    });
    const runs = await req.db.flowRun.findMany({
      where: { conversationId: { in: rows.map((r) => r.id) }, status: 'ACTIVE' },
      select: { conversationId: true },
    });
    const flowing = new Set(runs.map((r) => r.conversationId));
    return {
      conversations: rows.map((r) => ({
        ...toConversationDTO(r),
        // direction of the chat's newest message, kept on the conversation row (B1)
        needsReply: r.lastMessageDirection === 'IN',
        flowActive: flowing.has(r.id),
        tags: r.contact.tags,
      })),
      nextCursor: rows.length === 40 ? rows[rows.length - 1]!.id : null,
    };
  });

  /**
   * The open chat. Without query params: the newest 300 messages, exactly as before.
   * Optional (docs/OPTIMIZATION.md F5/B6):
   *  - limit=N           newest N messages, plus hasMore, the flow panel state and lastInboundAt;
   *  - before=<id>       the page of (limit, default 50) messages older than that message ("Load earlier");
   *  - after=<id>        only messages newer than that message (the 5 s poll), plus `updates`: the 20
   *                      latest messages up to it, so delivery ticks / failures still arrive.
   */
  app.get('/conversations/:id/messages', async (req) => {
    const { id } = parse(idParam, req.params);
    const q = parse(threadQuerySchema, req.query);
    const convo = await req.db.conversation.findFirst({ where: { id }, select: threadConversationSelect });
    if (!convo) throw notFound('Conversation not found');
    const visible = { conversationId: id, NOT: { content: { startsWith: '[memory]' } } };

    const anchorId = q.after ?? q.before;
    const anchor = anchorId
      ? await req.db.message.findFirst({
          where: { id: anchorId, conversationId: id },
          select: { createdAt: true },
        })
      : null;
    if (anchorId && !anchor) throw badRequest('Unknown message for this conversation');
    // (createdAt, id) is a total order, so pages never skip or repeat a message
    const newer = anchor && {
      OR: [{ createdAt: { gt: anchor.createdAt } }, { createdAt: anchor.createdAt, id: { gt: anchorId! } }],
    };
    const notNewer = anchor && {
      OR: [{ createdAt: { lt: anchor.createdAt } }, { createdAt: anchor.createdAt, id: { lte: anchorId! } }],
    };
    const desc = [{ createdAt: 'desc' as const }, { id: 'desc' as const }];

    if (q.before) {
      const limit = q.limit ?? 50;
      const rows = await req.db.message.findMany({
        where: { ...visible, AND: [notNewer!, { NOT: { id: q.before } }] },
        orderBy: desc,
        take: limit + 1,
      });
      return { messages: rows.slice(0, limit).reverse().map(toMessageDTO), hasMore: rows.length > limit };
    }

    const details = async () => ({
      conversation: toConversationDTO(convo),
      summary: convo.summary,
      contact: {
        profile: convo.contact.profile,
        summary: convo.contact.summary,
        tags: convo.contact.tags,
        firstSeenAt: convo.contact.firstSeenAt.toISOString(),
        lead: await req.db.lead.findFirst({
          where: { contactId: convo.contactId },
          orderBy: { createdAt: 'desc' },
          select: { name: true, phone: true, email: true, interest: true, notes: true, createdAt: true },
        }),
      },
    });
    const extras = async () => {
      const [flow, lastIn] = await Promise.all([
        conversationFlowState(req.db, id, convo.aiPausedUntil),
        req.db.message.findFirst({
          where: { conversationId: id, direction: 'IN' },
          orderBy: { createdAt: 'desc' },
          select: { createdAt: true },
        }),
      ]);
      return { flow, lastInboundAt: lastIn?.createdAt.toISOString() ?? null };
    };

    if (q.after) {
      const [rows, recent] = await Promise.all([
        req.db.message.findMany({
          where: { ...visible, AND: [newer!] },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          take: 301,
        }),
        req.db.message.findMany({ where: { ...visible, AND: [notNewer!] }, orderBy: desc, take: 20 }),
      ]);
      if (rows.length <= 300)
        return {
          ...(await details()),
          ...(await extras()),
          messages: rows.map(toMessageDTO),
          updates: recent.reverse().map(toMessageDTO),
        };
      // far behind (e.g. a laptop waking up): start over from the newest page
    }

    if (q.limit || q.after) {
      const limit = q.limit ?? 50;
      const rows = await req.db.message.findMany({ where: visible, orderBy: desc, take: limit + 1 });
      return {
        ...(await details()),
        ...(await extras()),
        messages: rows.slice(0, limit).reverse().map(toMessageDTO),
        hasMore: rows.length > limit,
        ...(q.after ? { reset: true } : {}),
      };
    }

    const messages = await req.db.message.findMany({
      where: visible,
      orderBy: { createdAt: 'desc' }, // the newest 300, shown oldest first
      take: 300,
    });
    messages.reverse();
    return { ...(await details()), messages: messages.map(toMessageDTO) };
  });

  app.post(
    '/conversations/:id/reply',
    { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
    async (req) => {
      const { id } = parse(idParam, req.params);
      const { text } = parse(z.object({ text: z.string().trim().min(1).max(4000) }), req.body);
      const convo = await req.db.conversation.findFirst({ where: { id } });
      if (!convo) throw notFound('Conversation not found');
      try {
        await sendOwnerReply(id, user(req).id, text);
      } catch (err) {
        throw badRequest(`Could not send: ${(err as Error).message}`);
      }
      return { ok: true };
    },
  );

  app.post(
    '/conversations/:id/template',
    { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
    async (req) => {
      const { id } = parse(idParam, req.params);
      const input = parse(
        z.object({
          templateId: z.string().min(1),
          params: z.array(z.string().trim().min(1).max(1000)).max(20).default([]),
        }),
        req.body,
      );
      const u = user(req);
      if (!plan(u.plan).limits.templates)
        throw paymentRequired('WhatsApp templates are part of the Growth plan. Upgrade to use them.');
      const convo = await req.db.conversation.findFirst({ where: { id } });
      if (!convo) throw notFound('Conversation not found');
      try {
        await sendOwnerTemplate(id, u.id, input.templateId, input.params);
      } catch (err) {
        throw badRequest(`Could not send: ${(err as Error).message}`);
      }
      return { ok: true };
    },
  );

  /** Message a number that has not chatted yet: WhatsApp requires a template first. */
  app.post(
    '/conversations/start',
    { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } },
    async (req) => {
      const input = parse(
        z.object({
          channelId: z.string().min(1),
          phone: z.string().trim().min(8).max(25),
          templateId: z.string().min(1),
          params: z.array(z.string().trim().min(1).max(1000)).max(20).default([]),
        }),
        req.body,
      );
      const u = user(req);
      if (!plan(u.plan).limits.templates)
        throw paymentRequired('WhatsApp templates are part of the Growth plan. Upgrade to use them.');
      const channel = await req.db.channel.findFirst({
        where: { id: input.channelId, type: 'WHATSAPP_CLOUD' },
      });
      if (!channel) throw notFound('WhatsApp Business API channel not found');
      let phone = normalizePhone(input.phone).replace(/^0+/, '');
      if (phone.length === 10) phone = `91${phone}`; // Indian number without country code
      if (phone.length < 8 || phone.length > 15)
        throw badRequest('Enter the number with country code, e.g. 919876543210');
      const convo = await openCloudConversation(channel, phone);
      try {
        await sendOwnerTemplate(convo.id, u.id, input.templateId, input.params);
      } catch (err) {
        throw badRequest(`Could not send: ${(err as Error).message}`);
      }
      return { conversationId: convo.id };
    },
  );

  /** Block or unblock a customer from AI replies (audit H2). */
  app.patch('/contacts/:id', async (req) => {
    const { id } = parse(idParam, req.params);
    const { blocked } = parse(contactUpdateSchema, req.body);
    const res = await req.db.contact.updateMany({
      where: { id },
      data: { blockedAt: blocked ? new Date() : null },
    });
    if (!res.count) throw notFound('Contact not found');
    return { ok: true, blocked };
  });

  // ---------------- Appointments & leads ----------------
  app.get('/appointments', async (req) => {
    const q = parse(z.object({ scope: z.enum(['upcoming', 'past', 'all']).default('upcoming') }), req.query);
    const now = new Date();
    const appointments = await req.db.appointment.findMany({
      where:
        q.scope === 'upcoming'
          ? { startsAt: { gte: now } }
          : q.scope === 'past'
            ? { startsAt: { lt: now } }
            : {},
      orderBy: { startsAt: q.scope === 'past' ? 'desc' : 'asc' },
      take: 200,
    });
    return { appointments };
  });

  app.patch('/appointments/:id', async (req) => {
    const { id } = parse(idParam, req.params);
    const { status } = parse(appointmentUpdateSchema, req.body);
    const res = await req.db.appointment.updateMany({ where: { id }, data: { status } });
    if (!res.count) throw notFound('Appointment not found');
    return { ok: true };
  });

  app.get('/leads', async (req) => {
    const leads = await req.db.lead.findMany({
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: { contact: { select: { tags: true, channelType: true } } },
    });
    return {
      leads: leads.map(({ contact, ...l }) => ({
        ...l,
        tags: contact?.tags ?? [],
        source: contact?.channelType ?? null,
      })),
    };
  });

  /** All leads as CSV (spreadsheet-safe: cells starting with = + - @ are prefixed with '). */
  app.get('/leads.csv', async (req, reply) => {
    const leads = await req.db.lead.findMany({ orderBy: { createdAt: 'desc' }, take: 10_000 });
    const cell = (v: unknown) => {
      let s = v == null ? '' : v instanceof Date ? v.toISOString() : String(v);
      if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const rows = [
      ['Created', 'Name', 'Phone', 'Email', 'Interest', 'Notes'],
      ...leads.map((l) => [l.createdAt, l.name, l.phone, l.email, l.interest, l.notes]),
    ];
    reply
      .header('content-type', 'text/csv; charset=utf-8')
      .header('content-disposition', 'attachment; filename="leads.csv"');
    return '﻿' + rows.map((r) => r.map(cell).join(',')).join('\r\n');
  });

  // ---------------- Learning (customer memory) ----------------
  app.get('/learning', async (req) => {
    const { page, pageSize, search } = parse(
      paginationSchema.extend({ search: z.string().trim().max(100).optional() }),
      req.query,
    );
    const where = {
      AND: [
        { OR: [{ summary: { not: '' } }, { NOT: { profile: { equals: {} } } }] },
        ...(search
          ? [
              {
                OR: [
                  { name: { contains: search, mode: 'insensitive' as const } },
                  { phone: { contains: search } },
                  { summary: { contains: search, mode: 'insensitive' as const } },
                ],
              },
            ]
          : []),
      ],
    };
    const [items, total, contacts] = await Promise.all([
      req.db.contact.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          conversations: {
            select: { id: true, summary: true, lastMessageAt: true },
            orderBy: { lastMessageAt: 'desc' },
            take: 1,
          },
        },
      }),
      req.db.contact.count({ where }),
      req.db.contact.count(),
    ]);
    return {
      items: items.map((c) => ({
        id: c.id,
        name: c.name,
        phone: c.phone,
        channelType: c.channelType,
        profile: c.profile,
        summary: c.summary,
        messageCount: c.messageCount,
        lastSeenAt: c.lastSeenAt,
        conversation: c.conversations[0] ?? null,
      })),
      total,
      totalContacts: contacts,
      page,
      pageSize,
    };
  });

  app.delete('/learning/:id', async (req) => {
    const { id } = parse(idParam, req.params);
    const res = await req.db.contact.updateMany({ where: { id }, data: { profile: {}, summary: '' } });
    if (!res.count) throw notFound('Contact not found');
    return { ok: true };
  });

  // ---------------- Logs ----------------
  app.get('/logs', async (req) => {
    const q = parse(
      z.object({
        level: z.enum(['ALL', 'INFO', 'WARN', 'ERROR']).default('ALL'),
        page: z.coerce.number().int().min(1).default(1),
        /** event type prefix, e.g. "flow." or "reply." */
        type: z.string().trim().max(60).optional(),
        days: z.coerce.number().int().min(1).max(90).optional(),
      }),
      req.query,
    );
    const where = {
      ...(q.level === 'ALL' ? {} : { level: q.level }),
      ...(q.type ? { type: { startsWith: q.type } } : {}),
      ...(q.days ? { createdAt: { gte: new Date(Date.now() - q.days * 86_400_000) } } : {}),
    };
    const [items, total] = await Promise.all([
      req.db.eventLog.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (q.page - 1) * 50, take: 50 }),
      req.db.eventLog.count({ where }),
    ]);
    return { items, total, page: q.page, pageSize: 50 };
  });
}
