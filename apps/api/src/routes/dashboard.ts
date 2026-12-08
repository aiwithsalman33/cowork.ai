import type { FastifyInstance } from 'fastify';
import { Prisma } from '@prisma/client';
import { prisma } from '../db/client.js';
import { IMPACT, type DashboardDTO } from '@cowork/shared';
import { authenticate, user } from '../plugins/auth.js';
import { isPlanActive, limitsFor, monthStart } from '../services/plan.js';
import { conversationListSelect, toChannelDTO, toConversationDTO } from '../services/dto.js';
import { getCachedDashboard, setCachedDashboard } from '../services/dashboard-cache.js';

type DayRow = { day: Date; n: number };

/** Daily counts for the last 30 UTC days from one table (raw SQL, always filtered by userId). */
async function daily(
  table: 'Message' | 'Conversation' | 'Lead' | 'FlowRun',
  userId: string,
  column: string,
  extra = Prisma.empty,
) {
  const rows = await prisma.$queryRaw<DayRow[]>(Prisma.sql`
    SELECT date_trunc('day', ${Prisma.raw(`"${column}"`)}) AS day, count(*)::int AS n
    FROM ${Prisma.raw(`"${table}"`)}
    WHERE "userId" = ${userId} AND ${Prisma.raw(`"${column}"`)} >= now() - interval '30 days' ${extra}
    GROUP BY 1`);
  return new Map(rows.map((r) => [r.day.toISOString().slice(0, 10), r.n]));
}

/** The three daily Message counts of the chart in one pass over the last 30 days (B2). */
async function dailyMessages(userId: string) {
  const rows = await prisma.$queryRaw<{ day: Date; inbound: number; outbound: number; ai: number }[]>`
    SELECT date_trunc('day', "createdAt") AS day,
           count(*) FILTER (WHERE "direction" = 'IN')::int AS inbound,
           count(*) FILTER (WHERE "direction" = 'OUT')::int AS outbound,
           count(*) FILTER (WHERE "direction" = 'OUT' AND "role" = 'ASSISTANT')::int AS ai
    FROM "Message"
    WHERE "userId" = ${userId} AND "createdAt" >= now() - interval '30 days'
    GROUP BY 1`;
  const key = (r: { day: Date }) => r.day.toISOString().slice(0, 10);
  return {
    inM: new Map(rows.map((r) => [key(r), r.inbound])),
    outM: new Map(rows.map((r) => [key(r), r.outbound])),
    ai: new Map(rows.map((r) => [key(r), r.ai])),
  };
}

async function series(userId: string): Promise<DashboardDTO['series']> {
  const [{ inM, outM, ai }, conv, leads, runs] = await Promise.all([
    dailyMessages(userId),
    daily('Conversation', userId, 'createdAt'),
    daily('Lead', userId, 'createdAt'),
    daily('FlowRun', userId, 'startedAt'),
  ]);
  const out: DashboardDTO['series'] = [];
  const today = new Date();
  for (let i = 29; i >= 0; i--) {
    const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - i))
      .toISOString()
      .slice(0, 10);
    out.push({
      date: d,
      messagesIn: inM.get(d) ?? 0,
      messagesOut: outM.get(d) ?? 0,
      conversations: conv.get(d) ?? 0,
      aiReplies: ai.get(d) ?? 0,
      leads: leads.get(d) ?? 0,
      flowRuns: runs.get(d) ?? 0,
    });
  }
  return out;
}

type MessageStats = {
  totalMessages: number;
  userMessages: number;
  botReplies: number;
  messagesToday: number;
  monthUsed: number;
  tokens: bigint;
};

/**
 * Every Message number on the dashboard from ONE pass over the tenant's messages (B2), instead of
 * five separate counts/sums over the whole history. Same filters as before:
 * total = role ≠ SYSTEM, user messages = IN, bot replies = OUT+ASSISTANT (also this month's quota).
 */
async function messageStats(userId: string, today: Date): Promise<MessageStats> {
  const [row] = await prisma.$queryRaw<MessageStats[]>`
    SELECT count(*) FILTER (WHERE "role" <> 'SYSTEM')::int AS "totalMessages",
           count(*) FILTER (WHERE "direction" = 'IN')::int AS "userMessages",
           count(*) FILTER (WHERE "direction" = 'OUT' AND "role" = 'ASSISTANT')::int AS "botReplies",
           count(*) FILTER (WHERE "role" <> 'SYSTEM' AND "createdAt" >= ${today})::int AS "messagesToday",
           count(*) FILTER (WHERE "direction" = 'OUT' AND "role" = 'ASSISTANT'
                             AND "createdAt" >= ${monthStart()})::int AS "monthUsed",
           (coalesce(sum("tokensIn"), 0) + coalesce(sum("tokensOut"), 0))::bigint AS tokens
    FROM "Message"
    WHERE "userId" = ${userId}`;
  return row!;
}

function startOfToday(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

export async function dashboardRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticate);

  app.get('/dashboard', async (req): Promise<DashboardDTO> => {
    const db = req.db;
    const u = user(req);
    const cached = getCachedDashboard(u);
    if (cached) return cached;
    const today = startOfToday();

    const [
      agent,
      keyCount,
      channels,
      { totalMessages, userMessages, botReplies, messagesToday, monthUsed, tokens },
      conversationsToday,
      uniqueUsers,
      newUsersToday,
      recent,
      skills,
      knowledgeCount,
      flowCount,
      daySeries,
    ] = await Promise.all([
      db.agent.findFirst(),
      db.apiKey.count(),
      db.channel.findMany({ orderBy: { createdAt: 'asc' } }),
      messageStats(u.id, today), // raw SQL: always filtered by this tenant's userId
      db.conversation.count({ where: { lastMessageAt: { gte: today } } }),
      db.contact.count(),
      db.contact.count({ where: { firstSeenAt: { gte: today } } }),
      db.conversation.findMany({
        orderBy: { lastMessageAt: 'desc' },
        take: 5,
        select: conversationListSelect,
      }),
      db.userSkill.findMany({ where: { enabled: true }, include: { skill: true }, take: 50 }),
      db.knowledgeDocument.count(),
      db.flow.count({ where: { status: 'PUBLISHED' } }),
      series(u.id),
    ]);

    const planActive = isPlanActive(u);
    const connected = channels.some((c) => c.status === 'CONNECTED');
    const minutesSaved = botReplies * IMPACT.minutesSavedPerReply;
    const userMsgsReplied =
      userMessages === 0 ? 0 : Math.min(100, Math.round((botReplies / userMessages) * 100));

    const payload: DashboardDTO = {
      impact: {
        messagesHandled: botReplies,
        minutesSaved,
        moneySavedInr: Math.round((minutesSaved / 60) * IMPACT.hourlyCostInr),
        tokensUsed: Number(tokens),
        availability:
          planActive && agent?.isActive && connected
            ? '24/7'
            : planActive && agent?.isActive
              ? 'Not connected'
              : 'Paused',
      },
      stats: {
        messagesToday,
        conversationsToday,
        newUsersToday,
        replyRate: userMsgsReplied,
        totalMessages,
        uniqueUsers,
        userMessages,
        botReplies,
      },
      checklist: {
        customized: !!agent?.customized,
        aiKey: keyCount > 0 && !!agent?.provider,
        channel: connected,
        testMessage: userMessages > 0,
        knowledge:
          knowledgeCount > 0 ||
          !!(agent?.businessDetails || agent?.productsServices || agent?.commonQuestions),
        flow: flowCount > 0,
      },
      series: daySeries,
      recentConversations: recent.map(toConversationDTO),
      activeSkills: skills.map((s) => ({ slug: s.skill.slug, name: s.skill.name, icon: s.skill.icon })),
      channels: channels.map(toChannelDTO),
      agent: {
        name: agent?.name ?? 'Assistant',
        isActive: agent?.isActive ?? true,
        provider: agent?.provider ?? null,
        model: agent?.model ?? null,
        planActive,
      },
      usage: {
        messagesThisMonth: monthUsed,
        messageLimit: Number.isFinite(limitsFor(u).messagesPerMonth) ? limitsFor(u).messagesPerMonth : 0,
      },
    };
    setCachedDashboard(u, payload);
    return payload;
  });
}
