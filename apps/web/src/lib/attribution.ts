'use client';
import type { Attribution } from '@cowork/shared/schemas';

/**
 * Remembers where a visitor came from (utm_* tags, an affiliate coupon, the external referrer) so
 * signup can store it and checkout can pre-fill the coupon. Kept in this browser for 30 days; a new
 * tagged link replaces the old tags (last click wins).
 */
const KEY = 'cw_attribution';
const TTL_MS = 30 * 86_400_000;
const UTM = {
  utm_source: 'utmSource',
  utm_medium: 'utmMedium',
  utm_campaign: 'utmCampaign',
  utm_term: 'utmTerm',
  utm_content: 'utmContent',
} as const;

type Stored = Attribution & { at: number };

function read(): Stored | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Stored | null;
    return v && Date.now() - v.at < TTL_MS ? v : null;
  } catch {
    return null;
  }
}

/** Call on every page load: saves tags and coupon from the URL, and the first external referrer. */
export function captureAttribution() {
  try {
    const params = new URLSearchParams(window.location.search);
    const prev = read();
    const next: Stored = { ...(prev ?? {}), at: prev?.at ?? Date.now() };
    let changed = !prev;

    const tags: Partial<Attribution> = {};
    for (const [param, field] of Object.entries(UTM)) {
      const v = params.get(param)?.trim();
      if (v) tags[field] = v.slice(0, 100);
    }
    if (Object.keys(tags).length) {
      for (const field of Object.values(UTM)) delete next[field];
      Object.assign(next, tags);
      next.at = Date.now();
      changed = true;
    }
    const coupon = (params.get('coupon') ?? params.get('ref'))?.trim().toUpperCase();
    if (coupon && /^[A-Z0-9][A-Z0-9_-]{2,31}$/.test(coupon)) {
      next.coupon = coupon;
      next.at = Date.now();
      changed = true;
    }
    if (!next.referrer && document.referrer) {
      const ref = new URL(document.referrer);
      if (ref.host !== window.location.host) {
        next.referrer = `${ref.origin}${ref.pathname}`.slice(0, 300);
        changed = true;
      }
    }
    if (changed) localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // storage blocked or a malformed URL: tracking is best effort
  }
}

/** What signup sends to the server. */
export function getAttribution(): Attribution | undefined {
  const v = read();
  if (!v) return undefined;
  const { at: _at, ...rest } = v;
  return Object.values(rest).some(Boolean) ? rest : undefined;
}

/** The affiliate coupon from the last link this browser opened, if any. */
export const storedCoupon = () => read()?.coupon ?? null;
