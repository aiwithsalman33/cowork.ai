import { prisma } from '../db/client.js';

/** Kill switches for the v2 features: ON for everyone by default (v3), an admin can turn one off. */
export const V2_FLAGS = {
  flows: 'Flows: chat flows with buttons, lists and questions on WhatsApp and Telegram',
  knowledge_docs: 'Knowledge sources: documents, CSV/Excel files and Google Sheets the agent can search',
  product_sheets: 'Products sheet: sync a product catalogue from Google Sheets',
} as const;
export type V2Flag = keyof typeof V2_FLAGS;
export const v2FlagDefault = () => true;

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
