/**
 * WhatsApp Business Cloud API (Meta Graph API).
 * - Webhook verify: GET with hub.mode=subscribe, hub.verify_token, hub.challenge → echo challenge as text.
 * - Webhook POST: X-Hub-Signature-256: sha256=<HMAC-SHA256(appSecret, rawBody)>.
 * - Send: POST /{version}/{phone-number-id}/messages
 * Graph version is configurable via WA_GRAPH_VERSION.
 */
import { env } from '../config.js';
import { hmacSha256Hex, safeEqual } from '../lib/crypto.js';
import { VOICE_PLACEHOLDER, type NormalizedInbound } from './telegram.js';

export interface CloudConfig {
  phoneNumberId: string;
  businessAccountId?: string;
  accessToken: string;
  appSecret: string;
  displayPhone?: string;
}

const graph = (path: string) => `https://graph.facebook.com/${env.WA_GRAPH_VERSION}/${path}`;

export class CloudApiError extends Error {
  constructor(
    message: string,
    /** HTTP status from Meta (0 = network error / timeout) */
    public status = 0,
    /** Meta error code, e.g. 131030 */
    public code?: number,
  ) {
    super(message);
  }
  /** Worth trying again later: Meta is down or rate-limiting, or the network failed. */
  get retryable() {
    return (
      this.status === 0 ||
      this.status === 429 ||
      this.status >= 500 ||
      this.code === 130429 ||
      this.code === 131016
    );
  }
}

/** Plain-language explanation for the Meta errors owners hit most. */
export function cloudErrorHint(code: number | undefined, message: string): string | null {
  if (code === 131030 || /not in allowed list/i.test(message))
    return 'This number is a Meta test number: it can only message phone numbers added under “To” in Meta → WhatsApp → API Setup. Add the customer’s number there, or add your real business number to go live.';
  if (code === 190 || /access token|session has expired/i.test(message))
    return 'The access token is invalid or expired. Create a permanent System User token in Meta Business Settings and add the number again.';
  if (code === 10 || code === 200 || code === 100 || /permission/i.test(message))
    return 'The token is missing permissions or the ID is wrong. The token needs whatsapp_business_messaging and whatsapp_business_management, and the Business Account ID must be the WhatsApp Business Account ID (not the App ID or phone number ID).';
  if (code === 131047 || /re-engagement|24 hours/i.test(message))
    return 'More than 24 hours since the customer’s last message: only approved templates can be sent.';
  if (code === 133010 || /not registered/i.test(message))
    return 'The phone number isn’t registered for the Cloud API yet. Register it in Meta → WhatsApp → API Setup.';
  if (code === 131042 || /payment/i.test(message))
    return 'Meta reports a billing problem on the WhatsApp Business Account. Add a payment method in Meta Business Settings.';
  return null;
}

async function graphFetch<T>(
  cfg: CloudConfig,
  path: string,
  init: { method: 'GET' | 'POST'; body?: unknown },
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(graph(path), {
      method: init.method,
      headers: { authorization: `Bearer ${cfg.accessToken}`, 'content-type': 'application/json' },
      ...(init.body ? { body: JSON.stringify(init.body) } : {}),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (err) {
    throw new CloudApiError(`Could not reach WhatsApp (${(err as Error).message})`, 0);
  }
  const data = (await res.json().catch(() => ({}))) as T & {
    error?: { message?: string; code?: number; error_user_msg?: string; error_data?: { details?: string } };
  };
  if (!res.ok) {
    const e = data.error;
    const parts = [e?.message, e?.error_user_msg, e?.error_data?.details].filter(Boolean);
    const msg = [...new Set(parts)].join(' — ') || `WhatsApp Cloud API error (${res.status})`;
    const hint = cloudErrorHint(e?.code, msg);
    throw new CloudApiError(hint ? `${hint} (Meta: ${msg})` : msg, res.status, e?.code);
  }
  return data;
}

/** Downloads received media (voice notes). Meta's media URLs need the access token and expire in ~5 min. */
export async function downloadMedia(
  cfg: CloudConfig,
  mediaId: string,
  maxBytes: number,
): Promise<{ data: Buffer; mime: string }> {
  const meta = await graphFetch<{ url?: string; mime_type?: string; file_size?: number }>(
    cfg,
    encodeURIComponent(mediaId),
    { method: 'GET' },
  );
  if (!meta.url) throw new CloudApiError('WhatsApp did not return a media URL', 0);
  if (meta.file_size && meta.file_size > maxBytes) throw new CloudApiError('Media file is too large', 0);
  const res = await fetch(meta.url, {
    headers: { authorization: `Bearer ${cfg.accessToken}` },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new CloudApiError(`Media download failed (${res.status})`, res.status);
  const data = Buffer.from(await res.arrayBuffer());
  if (data.length > maxBytes) throw new CloudApiError('Media file is too large', 0);
  return { data, mime: meta.mime_type ?? res.headers.get('content-type') ?? 'audio/ogg' };
}

/** Confirms the credentials can read the phone number. */
export async function verifyCredentials(cfg: CloudConfig) {
  return graphFetch<{ display_phone_number?: string; verified_name?: string; id: string }>(
    cfg,
    `${cfg.phoneNumberId}?fields=display_phone_number,verified_name`,
    { method: 'GET' },
  );
}

export async function sendText(cfg: CloudConfig, to: string, body: string): Promise<string> {
  const chunks = body.match(/[\s\S]{1,4000}/g) ?? [body];
  let id = '';
  for (const chunk of chunks) {
    const r = await graphFetch<{ messages?: { id: string }[] }>(cfg, `${cfg.phoneNumberId}/messages`, {
      method: 'POST',
      body: {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to,
        type: 'text',
        text: { preview_url: false, body: chunk },
      },
    });
    id = r.messages?.[0]?.id ?? id;
  }
  return id;
}

async function sendPayload(cfg: CloudConfig, to: string, payload: Record<string, unknown>): Promise<string> {
  const r = await graphFetch<{ messages?: { id: string }[] }>(cfg, `${cfg.phoneNumberId}/messages`, {
    method: 'POST',
    body: { messaging_product: 'whatsapp', recipient_type: 'individual', to, ...payload },
  });
  return r.messages?.[0]?.id ?? '';
}

/** Native reply buttons (1-3, titles up to 20 chars). */
export function sendButtons(
  cfg: CloudConfig,
  to: string,
  text: string,
  buttons: { id: string; title: string }[],
) {
  return sendPayload(cfg, to, {
    type: 'interactive',
    interactive: {
      type: 'button',
      body: { text: text.slice(0, 1024) },
      action: {
        buttons: buttons
          .slice(0, 3)
          .map((b) => ({ type: 'reply', reply: { id: b.id, title: b.title.slice(0, 20) } })),
      },
    },
  });
}

/** Native list message (up to 10 rows). */
export function sendList(
  cfg: CloudConfig,
  to: string,
  text: string,
  button: string,
  rows: { id: string; title: string; description?: string }[],
) {
  return sendPayload(cfg, to, {
    type: 'interactive',
    interactive: {
      type: 'list',
      body: { text: text.slice(0, 1024) },
      action: {
        button: button.slice(0, 20),
        sections: [
          {
            title: 'Options',
            rows: rows.slice(0, 10).map((r) => ({
              id: r.id,
              title: r.title.slice(0, 24),
              ...(r.description ? { description: r.description.slice(0, 72) } : {}),
            })),
          },
        ],
      },
    },
  });
}

export function sendMedia(
  cfg: CloudConfig,
  to: string,
  kind: 'image' | 'document' | 'video',
  url: string,
  caption: string,
) {
  return sendPayload(cfg, to, {
    type: kind,
    [kind]: { link: url, ...(caption ? { caption: caption.slice(0, 1024) } : {}) },
  });
}

/**
 * Marks the inbound message read and shows a typing indicator.
 * NOTE: `typing_indicator` on the read receipt is a 2025 Cloud API addition; treated as best-effort.
 */
export async function markReadWithTyping(cfg: CloudConfig, messageId: string) {
  await graphFetch(cfg, `${cfg.phoneNumberId}/messages`, {
    method: 'POST',
    body: {
      messaging_product: 'whatsapp',
      status: 'read',
      message_id: messageId,
      typing_indicator: { type: 'text' },
    },
  });
}

export function verifySignature(
  appSecret: string,
  rawBody: Buffer | undefined,
  header: string | undefined,
): boolean {
  if (!rawBody || !header?.startsWith('sha256=')) return false;
  return safeEqual(header.slice(7), hmacSha256Hex(appSecret, rawBody));
}

interface CloudWebhook {
  object?: string;
  entry?: {
    changes?: {
      field?: string;
      value?: {
        metadata?: { phone_number_id?: string };
        statuses?: {
          id: string;
          status: string;
          errors?: { code?: number; title?: string; error_data?: { details?: string } }[];
        }[];
        contacts?: { wa_id?: string; profile?: { name?: string } }[];
        messages?: {
          from: string;
          id: string;
          type: string;
          text?: { body?: string };
          button?: { text?: string };
          interactive?: {
            button_reply?: { id?: string; title?: string };
            list_reply?: { id?: string; title?: string };
          };
          image?: { caption?: string };
          audio?: { id: string; mime_type?: string; voice?: boolean };
        }[];
      };
    }[];
  }[];
}

export function parseWebhook(body: unknown, expectedPhoneNumberId: string): NormalizedInbound[] {
  const out: NormalizedInbound[] = [];
  const payload = body as CloudWebhook;
  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const v = change.value;
      if (!v?.messages || v.metadata?.phone_number_id !== expectedPhoneNumberId) continue;
      for (const m of v.messages) {
        const text =
          m.text?.body ??
          m.button?.text ??
          m.interactive?.button_reply?.title ??
          m.interactive?.list_reply?.title ??
          m.image?.caption ??
          (m.audio ? VOICE_PLACEHOLDER : null) ??
          (m.type !== 'text' ? `[${m.type} message]` : null);
        if (!text) continue;
        const name = v.contacts?.find((c) => c.wa_id === m.from)?.profile?.name ?? null;
        out.push({
          externalChatId: m.from,
          externalMessageId: m.id,
          dedupeId: m.id,
          text: text.slice(0, 4000),
          name,
          phone: m.from.replace(/\D/g, ''),
          replyId: (m.interactive?.button_reply?.id ?? m.interactive?.list_reply?.id)?.slice(0, 64) ?? null,
          audio: m.audio?.id ? { source: 'cloud', mediaId: m.audio.id, mime: m.audio.mime_type } : null,
        });
      }
    }
  }
  return out;
}

// ---------------- Message templates ----------------

export interface MetaTemplateComponent {
  type: 'HEADER' | 'BODY' | 'FOOTER' | 'BUTTONS';
  format?: string;
  text?: string;
  buttons?: { type: string; text: string; url?: string }[];
}

export interface MetaTemplate {
  id: string;
  name: string;
  language: string;
  status: string;
  category: string;
  components: MetaTemplateComponent[];
}

function requireWaba(cfg: CloudConfig): string {
  if (!cfg.businessAccountId) {
    throw new CloudApiError('Add your WhatsApp Business Account ID to use templates.');
  }
  return cfg.businessAccountId;
}

/** All templates of the WhatsApp Business Account (follows paging, max 1000). */
export async function listTemplates(cfg: CloudConfig): Promise<MetaTemplate[]> {
  const waba = requireWaba(cfg);
  const out: MetaTemplate[] = [];
  let after: string | undefined;
  for (let page = 0; page < 10; page++) {
    const r = await graphFetch<{
      data?: MetaTemplate[];
      paging?: { cursors?: { after?: string }; next?: string };
    }>(
      cfg,
      `${waba}/message_templates?fields=id,name,language,status,category,components&limit=100${after ? `&after=${after}` : ''}`,
      { method: 'GET' },
    );
    out.push(...(r.data ?? []));
    if (!r.paging?.next || !r.paging.cursors?.after) break;
    after = r.paging.cursors.after;
  }
  return out;
}

/** Submits a new template to Meta for review. Returns its id and review status. */
export async function createTemplate(
  cfg: CloudConfig,
  t: {
    name: string;
    language: string;
    category: string;
    header?: string;
    body: string;
    footer?: string;
    examples: string[];
  },
) {
  const waba = requireWaba(cfg);
  const components: Record<string, unknown>[] = [];
  if (t.header) components.push({ type: 'HEADER', format: 'TEXT', text: t.header });
  components.push({
    type: 'BODY',
    text: t.body,
    ...(t.examples.length ? { example: { body_text: [t.examples] } } : {}),
  });
  if (t.footer) components.push({ type: 'FOOTER', text: t.footer });
  return graphFetch<{ id: string; status?: string; category?: string }>(cfg, `${waba}/message_templates`, {
    method: 'POST',
    body: { name: t.name, language: t.language, category: t.category, components },
  });
}

/** Sends an approved template; build `components` with template-fields.ts. */
export async function sendTemplate(
  cfg: CloudConfig,
  to: string,
  t: { name: string; language: string },
  components: Record<string, unknown>[],
): Promise<string> {
  const r = await graphFetch<{ messages?: { id: string }[] }>(cfg, `${cfg.phoneNumberId}/messages`, {
    method: 'POST',
    body: {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to,
      type: 'template',
      template: {
        name: t.name,
        language: { code: t.language },
        ...(components.length ? { components } : {}),
      },
    },
  });
  return r.messages?.[0]?.id ?? '';
}

/** Counts distinct {{n}} placeholders. */
export function countVariables(text: string): number {
  return new Set([...text.matchAll(/\{\{\s*(\d+)\s*\}\}/g)].map((m) => m[1])).size;
}

/** Makes Meta deliver this account's messages and delivery reports to the app's webhook. */
export async function subscribeApp(cfg: CloudConfig) {
  await graphFetch(cfg, `${requireWaba(cfg)}/subscribed_apps`, { method: 'POST' });
}

/** Messages Meta accepted but later failed to deliver. */
export function parseFailures(body: unknown, expectedPhoneNumberId: string): { id: string; error: string }[] {
  const out: { id: string; error: string }[] = [];
  for (const entry of (body as CloudWebhook).entry ?? [])
    for (const change of entry.changes ?? []) {
      const v = change.value;
      if (v?.metadata?.phone_number_id !== expectedPhoneNumberId) continue;
      for (const st of v?.statuses ?? []) {
        if (st.status !== 'failed') continue;
        const e = st.errors?.[0];
        const text = [...new Set([e?.title, e?.error_data?.details].filter(Boolean))].join(' — ');
        out.push({
          id: st.id,
          error: `${text || 'WhatsApp could not deliver it'}${e?.code ? ` (${e.code})` : ''}`,
        });
      }
    }
  return out;
}

export interface TokenInfo {
  valid: boolean;
  appId: string | null;
  type: string | null;
  expiresAt: number | null;
  scopes: string[];
  /** WhatsApp Business Account IDs this token may manage (whatsapp_business_management targets) */
  manageableWabas: string[];
  /** WABA IDs this token may send messages for (whatsapp_business_messaging targets) */
  messagingWabas: string[];
}

/** Asks Meta what this token can do (GET /debug_token, inspecting the token with itself). */
export async function inspectToken(cfg: CloudConfig): Promise<TokenInfo> {
  const d = await graphFetch<{
    data?: {
      is_valid?: boolean;
      app_id?: string;
      type?: string;
      expires_at?: number;
      scopes?: string[];
      granular_scopes?: { scope: string; target_ids?: string[] }[];
    };
  }>(cfg, `debug_token?input_token=${encodeURIComponent(cfg.accessToken)}`, { method: 'GET' });
  const data = d.data ?? {};
  const targets = (scope: string) => data.granular_scopes?.find((g) => g.scope === scope)?.target_ids ?? [];
  return {
    valid: !!data.is_valid,
    appId: data.app_id ?? null,
    type: data.type ?? null,
    expiresAt: data.expires_at || null,
    scopes: data.scopes ?? [],
    manageableWabas: targets('whatsapp_business_management'),
    messagingWabas: targets('whatsapp_business_messaging'),
  };
}

/** A plain explanation of why subscribing failed, from what the token can actually do. */
export function explainSubscribeFailure(info: TokenInfo, wabaId: string): string {
  if (!info.valid)
    return 'Meta says this access token is not valid (expired or revoked). Generate a new one.';
  const missing = ['whatsapp_business_management', 'whatsapp_business_messaging'].filter(
    (s) => !info.scopes.includes(s),
  );
  if (missing.length)
    return `The token is missing the ${missing.join(' and ')} permission${missing.length > 1 ? 's' : ''}. Generate a new System User token and tick ${missing.join(' and ')}.`;
  if (info.manageableWabas.length && !info.manageableWabas.includes(wabaId))
    return `The token can manage WhatsApp Business Account ${info.manageableWabas.join(', ')}, but not ${wabaId}. Use ${info.manageableWabas.length === 1 ? 'that ID' : 'one of those IDs'}, or give the system user access to ${wabaId} (Business Settings → System users → Add assets → WhatsApp accounts → Full control) and generate a new token.`;
  if (!info.manageableWabas.length)
    return `The token has the right permissions but no WhatsApp Business Account is assigned to it. In Business Settings → System users, add the WhatsApp account ${wabaId} as an asset with Full control, then generate a new token.`;
  return `Meta refused even though the token can manage ${wabaId}. Check that app ${info.appId ?? ''} is the app the phone number was set up in (WhatsApp → API Setup).`;
}

export interface WabaRef {
  id: string;
  name: string | null;
}

/**
 * Finds the WhatsApp Business Account that owns `cfg.phoneNumberId` among every account the token
 * can see: the typed ID, the token's granular-scope targets, and the WABAs of the businesses the
 * token can reach. Returns the owner (if found) and every account seen, for the error message.
 */
export async function findWabaForPhone(
  cfg: CloudConfig,
  token: TokenInfo | null,
): Promise<{ owner: WabaRef | null; seen: WabaRef[] }> {
  const seen = new Map<string, WabaRef>();
  const add = (id: string | undefined, name?: string | null) => {
    if (id && /^\d+$/.test(id) && !seen.has(id)) seen.set(id, { id, name: name ?? null });
  };
  add(cfg.businessAccountId);
  for (const id of [...(token?.manageableWabas ?? []), ...(token?.messagingWabas ?? [])]) add(id);
  // businesses the token can reach (needs business_management; ignore if not allowed)
  type Biz = {
    id: string;
    owned_whatsapp_business_accounts?: { data?: { id: string; name?: string }[] };
    client_whatsapp_business_accounts?: { data?: { id: string; name?: string }[] };
  };
  const bizList = await graphFetch<{ data?: Biz[] }>(
    cfg,
    'me/businesses?fields=id,owned_whatsapp_business_accounts{id,name},client_whatsapp_business_accounts{id,name}&limit=50',
    { method: 'GET' },
  ).catch(() => ({ data: [] as Biz[] }));
  for (const b of bizList.data ?? [])
    for (const w of [
      ...(b.owned_whatsapp_business_accounts?.data ?? []),
      ...(b.client_whatsapp_business_accounts?.data ?? []),
    ])
      add(w.id, w.name);
  // the typed ID may be a business (portfolio) ID: list its accounts too
  if (cfg.businessAccountId) {
    const asBiz = await graphFetch<Biz>(
      cfg,
      `${cfg.businessAccountId}?fields=owned_whatsapp_business_accounts{id,name},client_whatsapp_business_accounts{id,name}`,
      { method: 'GET' },
    ).catch(() => null);
    for (const w of [
      ...(asBiz?.owned_whatsapp_business_accounts?.data ?? []),
      ...(asBiz?.client_whatsapp_business_accounts?.data ?? []),
    ])
      add(w.id, w.name);
  }
  for (const w of [...seen.values()].slice(0, 25)) {
    const nums = await graphFetch<{ data?: { id: string }[] }>(
      cfg,
      `${w.id}/phone_numbers?fields=id&limit=100`,
      {
        method: 'GET',
      },
    ).catch(() => null);
    if (nums?.data?.some((n) => n.id === cfg.phoneNumberId)) return { owner: w, seen: [...seen.values()] };
  }
  return { owner: null, seen: [...seen.values()].filter((w) => w.id !== cfg.businessAccountId) };
}
