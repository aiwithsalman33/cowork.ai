import type { FastifyInstance } from 'fastify';
import { dashboardRoutes } from './dashboard.js';
import { agentRoutes } from './agent.js';
import { skillRoutes } from './skills.js';
import { channelRoutes } from './channels.js';
import { templateRoutes } from './templates.js';
import { inboxRoutes } from './inbox.js';
import { integrationRoutes } from './integrations.js';
import { webhookRoutes } from './webhooks.js';
import { billingRoutes, cashfreeWebhookRoutes } from './billing.js';
import { adminRoutes } from './admin/index.js';
import { publicRoutes } from './public.js';
import { knowledgeRoutes } from './knowledge.js';
import { productRoutes } from './products.js';
import { flowRoutes } from './flows.js';

/** Registers all tenant, admin and webhook routes. */
export async function registerRoutes(app: FastifyInstance) {
  await app.register(dashboardRoutes, { prefix: '/api' });
  await app.register(agentRoutes, { prefix: '/api' });
  await app.register(skillRoutes, { prefix: '/api' });
  await app.register(channelRoutes, { prefix: '/api' });
  await app.register(templateRoutes, { prefix: '/api' });
  await app.register(inboxRoutes, { prefix: '/api' });
  await app.register(integrationRoutes, { prefix: '/api' });
  await app.register(knowledgeRoutes, { prefix: '/api' });
  await app.register(productRoutes, { prefix: '/api' });
  await app.register(flowRoutes, { prefix: '/api' });
  await app.register(billingRoutes, { prefix: '/api' });
  await app.register(publicRoutes, { prefix: '/api/public' });
  await app.register(adminRoutes, { prefix: '/api/admin' });
  await app.register(webhookRoutes, { prefix: '/webhooks' });
  await app.register(cashfreeWebhookRoutes, { prefix: '/webhooks' });
}
