/** Telegram Bot API (https://core.telegram.org/bots/api). */
const BASE = 'https://api.telegram.org';

export class TelegramError extends Error {}

async function call<T>(token: string, method: string, body?: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${BASE}/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body ?? {}),
    signal: AbortSignal.timeout(15_000),
  });
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; result?: T; description?: string };
  if (!data.ok) throw new TelegramError(data.description ?? `Telegram ${method} failed (${res.status})`);
  return data.result as T;
}

export function getMe(token: string) {
  return call<{ id: number; username: string; first_name: string }>(token, 'getMe');
}

export function setWebhook(token: string, url: string, secretToken: string, dropPending = true) {
  return call<boolean>(token, 'setWebhook', {
    url,
    secret_token: secretToken,
    allowed_updates: ['message', 'callback_query'],
    drop_pending_updates: dropPending,
  });
}

export function deleteWebhook(token: string) {
  return call<boolean>(token, 'deleteWebhook', { drop_pending_updates: false });
}

export async function sendMessage(token: string, chatId: string, text: string): Promise<string> {
  // Telegram limit is 4096 chars per message
  const chunks = text.match(/[\s\S]{1,4000}/g) ?? [text];
  let lastId = '';
  for (const chunk of chunks) {
    const r = await call<{ message_id: number }>(token, 'sendMessage', { chat_id: chatId, text: chunk });
    lastId = String(r.message_id);
  }
  return lastId;
}

/** Message with an inline keyboard; each button's callback_data is its id (max 64 bytes). */
export async function sendKeyboard(
  token: string,
  chatId: string,
  text: string,
  rows: { text: string; data: string }[][],
): Promise<string> {
  const r = await call<{ message_id: number }>(token, 'sendMessage', {
    chat_id: chatId,
    text: text.slice(0, 4000),
    reply_markup: {
      inline_keyboard: rows.map((row) =>
        row.map((b) => ({ text: b.text, callback_data: b.data.slice(0, 64) })),
      ),
    },
  });
  return String(r.message_id);
}

export async function sendMedia(
  token: string,
  chatId: string,
  kind: 'image' | 'document' | 'video',
  url: string,
  caption: string,
): Promise<string> {
  const method = kind === 'image' ? 'sendPhoto' : kind === 'video' ? 'sendVideo' : 'sendDocument';
  const field = kind === 'image' ? 'photo' : kind;
  const r = await call<{ message_id: number }>(token, method, {
    chat_id: chatId,
    [field]: url,
    ...(caption ? { caption: caption.slice(0, 1000) } : {}),
  });
  return String(r.message_id);
}

/** Stops the button's loading spinner. Never throws. */
export async function answerCallback(token: string, callbackId: string) {
  await call(token, 'answerCallbackQuery', { callback_query_id: callbackId }).catch(() => null);
}

export function sendTyping(token: string, chatId: string) {
  return call<boolean>(token, 'sendChatAction', { chat_id: chatId, action: 'typing' });
}

interface TelegramFile {
  file_id: string;
  duration?: number;
  mime_type?: string;
  file_size?: number;
}

/** URL of a file the bot received (voice notes etc.). Bots can download files up to 20 MB. */
export async function fileUrl(token: string, fileId: string): Promise<string> {
  const f = await call<{ file_path?: string }>(token, 'getFile', { file_id: fileId });
  if (!f.file_path) throw new TelegramError('Telegram did not return a file path');
  return `${BASE}/file/bot${token}/${f.file_path}`;
}

export interface TelegramUpdate {
  update_id: number;
  message?: {
    message_id: number;
    date: number;
    text?: string;
    caption?: string;
    chat: { id: number; type: string; first_name?: string; last_name?: string; username?: string };
    from?: { id: number; first_name?: string; last_name?: string; username?: string; is_bot?: boolean };
    contact?: { phone_number: string; user_id?: number; first_name?: string };
    voice?: TelegramFile;
    audio?: TelegramFile;
  };
  callback_query?: {
    id: string;
    data?: string;
    from: { id: number; first_name?: string; last_name?: string; username?: string; is_bot?: boolean };
    message?: {
      message_id: number;
      chat: { id: number; type: string };
      reply_markup?: { inline_keyboard?: { text: string; callback_data?: string }[][] };
    };
  };
}

/** Where to fetch an inbound voice note; transcribed later by the queue worker (services/voice.ts). */
export type AudioRef =
  | { source: 'telegram'; fileId: string; mime?: string; seconds?: number; size?: number }
  | { source: 'cloud'; mediaId: string; mime?: string }
  | {
      source: 'baileys';
      url?: string;
      directPath?: string;
      /** base64 media key (needed to decrypt WhatsApp media) */
      mediaKey: string;
      mime?: string;
      seconds?: number;
      size?: number;
    };

/** Text stored for a voice note until it is transcribed. */
export const VOICE_PLACEHOLDER = '[voice message]';

export interface NormalizedInbound {
  externalChatId: string;
  externalMessageId: string;
  dedupeId: string;
  text: string;
  name: string | null;
  phone: string | null;
  /** id of the tapped button / list row (flows) */
  replyId?: string | null;
  /** set when the message is a voice note */
  audio?: AudioRef | null;
}

export function normalizeUpdate(u: TelegramUpdate): NormalizedInbound | null {
  const cb = u.callback_query;
  if (cb) {
    if (!cb.data || !cb.message || cb.message.chat.type !== 'private' || cb.from.is_bot) return null;
    const title =
      cb.message.reply_markup?.inline_keyboard?.flat().find((b) => b.callback_data === cb.data)?.text ??
      cb.data;
    return {
      externalChatId: String(cb.message.chat.id),
      externalMessageId: `cb:${cb.id}`,
      dedupeId: `cb:${cb.id}`,
      text: title.slice(0, 200),
      name: [cb.from.first_name, cb.from.last_name].filter(Boolean).join(' ') || cb.from.username || null,
      phone: null,
      replyId: cb.data.slice(0, 64),
    };
  }
  const m = u.message;
  if (!m || m.chat.type !== 'private' || m.from?.is_bot) return null;
  const name = [m.from?.first_name, m.from?.last_name].filter(Boolean).join(' ') || m.from?.username || null;
  // Only the sender's OWN contact card reveals their phone. A card without user_id, or for someone
  // else, is just text: anyone can share a card with any number on it (audit C1).
  const ownContact =
    m.contact && m.contact.user_id !== undefined && m.contact.user_id === m.from?.id
      ? m.contact.phone_number
      : null;
  const voice = m.voice ?? m.audio;
  const text =
    m.text ?? m.caption ?? (voice ? VOICE_PLACEHOLDER : null) ?? (ownContact ? '[shared contact]' : null);
  if (!text) return null;
  return {
    externalChatId: String(m.chat.id),
    externalMessageId: String(m.message_id),
    dedupeId: String(u.update_id),
    text: text.slice(0, 4000),
    name,
    phone: ownContact ? ownContact.replace(/\D/g, '') : null,
    audio:
      voice && !m.text
        ? {
            source: 'telegram',
            fileId: voice.file_id,
            mime: voice.mime_type,
            seconds: voice.duration,
            size: voice.file_size,
          }
        : null,
  };
}
