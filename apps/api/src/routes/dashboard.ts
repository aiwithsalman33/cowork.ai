import type { FastifyInstance } from 'fastify';
import { Prisma } from '@prisma/client';
import { prisma } from '../db/client.js';
import { IMPACT, type DashboardDTO } from '@cowork/shared';
import { authenticate, user } from '../plugins/auth.js';
import { isPlanActive, limitsFor, messagesThisMonth } from '../services/plan.js';
import { toChannelDTO, toConversationDTO } from '../services/dto.js';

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

async function series(userId: string): Promise<DashboardDTO['series']> {
  const [inM, outM, conv, ai, leads, runs] = await Promise.all([
    daily('Message', userId, 'createdAt', Prisma.sql`AND "direction" = 'IN'`),
    daily('Message', userId, 'createdAt', Prisma.sql`AND "direction" = 'OUT'`),
    daily('Conversation', userId, 'createdAt'),
    daily('Message', userId, 'createdAt', Prisma.sql`AND "direction" = 'OUT' AND "role" = 'ASSISTANT'`),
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
    const today = startOfToday();

    const [
      agent,
      keyCount,
      channels,
      totalMessages,
      userMessages,
      botReplies,
      messagesToday,
      conversationsToday,
      uniqueUsers,
      newUsersToday,
      tokens,
      recent,
      skills,
      monthUsed,
      knowledgeCount,
      flowCount,
      daySeries,
    ] = await Promise.all([
      db.agent.findFirst(),
      db.apiKey.count(),
      db.channel.findMany({ orderBy: { createdAt: 'asc' } }),
      db.message.count({ where: { role: { not: 'SYSTEM' } } }),
      db.message.count({ where: { direction: 'IN' } }),
      db.message.count({ where: { direction: 'OUT', role: 'ASSISTANT' } }),
      db.message.count({ where: { createdAt: { gte: today }, role: { not: 'SYSTEM' } } }),
      db.conversation.count({ where: { lastMessageAt: { gte: today } } }),
      db.contact.count(),
      db.contact.count({ where: { firstSeenAt: { gte: today } } }),
      db.message.aggregate({ _sum: { tokensIn: true, tokensOut: true } }),
      db.conversation.findMany({
        orderBy: { lastMessageAt: 'desc' },
        take: 5,
        include: { contact: true, channel: true },
      }),
      db.userSkill.findMany({ where: { enabled: true }, include: { skill: true }, take: 50 }),
      messagesThisMonth(u.id),
      db.knowledgeDocument.count(),
      db.flow.count({ where: { status: 'PUBLISHED' } }),
      series(u.id),
    ]);

    const planActive = isPlanActive(u);
    const connected = channels.some((c) => c.status === 'CONNECTED');
    const minutesSaved = botReplies * IMPACT.minutesSavedPerReply;
    const userMsgsReplied =
      userMessages === 0 ? 0 : Math.min(100, Math.round((botReplies / userMessages) * 100));

    return {
      impact: {
        messagesHandled: botReplies,
        minutesSaved,
        moneySavedInr: Math.round((minutesSaved / 60) * IMPACT.hourlyCostInr),
        tokensUsed: (tokens._sum.tokensIn ?? 0) + (tokens._sum.tokensOut ?? 0),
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
  });
}
