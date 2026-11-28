import { prisma } from '../db/client.js';
import { isProd } from '../config.js';

/** Flags for the v2 features. A missing row means OFF in production and ON elsewhere. */
export const V2_FLAGS = {
  flows: 'Flows: visual automations (keyword, button and schedule triggers)',
  knowledge_docs: 'Knowledge documents: upload PDF/DOCX/TXT files the agent can search',
  product_sheets: 'Products sheet: sync a product catalogue from Google Sheets',
} as const;
export type V2Flag = keyof typeof V2_FLAGS;
export const v2FlagDefault = () => !isProd;

/** Which v2 features are on for this user, for the web app. */
export async function v2Features(userId: string): Promise<Record<V2Flag, boolean>> {
  const keys = Object.keys(V2_FLAGS) as V2Flag[];
  const vals = await Promise.all(keys.map((k) => isFlagEnabled(k, userId)));
  return Object.fromEntries(keys.map((k, i) => [k, vals[i]])) as Record<V2Flag, boolean>;
}

const cache = new Map<string, { enabled: boolean; plans: string[]; at: number }>();
const TTL = 30_000;

/** A flag is on when enabled globally and (no plan restriction OR the user's plan is listed). */
export async function isFlagEnabled(key: string, userId?: string): Promise<boolean> {
  let f = cache.get(key);
  if (!f || Date.now() - f.at > TTL) {
    const row = await prisma.featureFlag.findUnique({ where: { key } });
    f = {
      enabled: row?.enabled ?? (key in V2_FLAGS ? v2FlagDefault() : true),
      plans: row?.plans ?? [],
      at: Date.now(),
    };
    cache.set(key, f);
  }
  if (!f.enabled) return false;
  if (!f.plans.length || !userId) return true;
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { plan: true } });
  return !!u && f.plans.includes(u.plan);
}

export function invalidateFlags() {
  cache.clear();
}
