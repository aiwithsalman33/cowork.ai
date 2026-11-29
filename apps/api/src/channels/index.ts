import type { Channel } from '@prisma/client';
import { decryptJson } from '../lib/crypto.js';
import * as baileys from './baileys.js';
import * as cloud from './whatsapp-cloud.js';
import * as telegram from './telegram.js';

export const CHANNEL_LABEL: Record<Channel['type'], string> = {
  TELEGRAM: 'Telegram',
  WHATSAPP_QR: 'WhatsApp',
  WHATSAPP_CLOUD: 'WhatsApp',
};

export function telegramToken(c: Channel): string {
  const cfg = decryptJson<{ botToken: string }>(c.encryptedConfig);
  if (!cfg) throw new Error('Telegram channel is missing its bot token');
  return cfg.botToken;
}

export function cloudConfig(c: Channel): cloud.CloudConfig {
  const cfg = decryptJson<cloud.CloudConfig>(c.encryptedConfig);
  if (!cfg) throw new Error('WhatsApp Cloud channel is missing credentials');
  return cfg;
}

/** Sends a text message on any channel type. Returns the provider message id. */
export async function sendText(c: Channel, to: string, text: string): Promise<string> {
  switch (c.type) {
    case 'TELEGRAM':
      return telegram.sendMessage(telegramToken(c), to, text);
    case 'WHATSAPP_CLOUD':
      return cloud.sendText(cloudConfig(c), to, text);
    case 'WHATSAPP_QR':
      return baileys.sendText(c.id, to, text);
  }
}

export type InteractiveMessage =
  | { kind: 'buttons'; text: string; buttons: { id: string; title: string }[] }
  | {
      kind: 'list';
      text: string;
      button: string;
      rows: { id: string; title: string; description?: string }[];
    }
  | { kind: 'media'; mediaKind: 'image' | 'document' | 'video'; url: string; caption: string };

/** Numbered text menu (WhatsApp QR has no native buttons); customers reply with the number or title. */
export function numberedMenu(text: string, items: { title: string; description?: string }[]): string {
  const lines = items.map((it, i) => `${i + 1}. ${it.title}${it.description ? ` - ${it.description}` : ''}`);
  return `${text}\n\n${lines.join('\n')}\n\nReply with a number.`;
}

/** Text form of an interactive message (what the inbox shows). */
export function interactiveText(m: InteractiveMessage): string {
  if (m.kind === 'buttons') return numberedMenu(m.text, m.buttons);
  if (m.kind === 'list') return numberedMenu(m.text, m.rows);
  return m.caption ? `[${m.mediaKind}] ${m.caption}` : `[${m.mediaKind}]`;
}

/** Sends buttons / a list / media in each channel's native form. Returns the provider message id. */
export async function sendInteractive(c: Channel, to: string, m: InteractiveMessage): Promise<string> {
  if (c.type === 'TELEGRAM') {
    const token = telegramToken(c);
    if (m.kind === 'media') return telegram.sendMedia(token, to, m.mediaKind, m.url, m.caption);
    const items = m.kind === 'buttons' ? m.buttons : m.rows;
    return telegram.sendKeyboard(
      token,
      to,
      m.text,
      items.map((it) => [{ text: it.title, data: it.id }]),
    );
  }
  if (c.type === 'WHATSAPP_CLOUD') {
    const cfg = cloudConfig(c);
    if (m.kind === 'buttons') return cloud.sendButtons(cfg, to, m.text, m.buttons);
    if (m.kind === 'list') return cloud.sendList(cfg, to, m.text, m.button, m.rows);
    return cloud.sendMedia(cfg, to, m.mediaKind, m.url, m.caption);
  }
  // WhatsApp QR: plain text
  if (m.kind === 'media') return baileys.sendText(c.id, to, m.caption ? `${m.caption}\n${m.url}` : m.url);
  return baileys.sendText(c.id, to, interactiveText(m));
}

/** Best-effort typing indicator. Never throws. */
export async function sendTyping(c: Channel, to: string, inboundExternalId?: string | null) {
  try {
    if (c.type === 'TELEGRAM') await telegram.sendTyping(telegramToken(c), to);
    else if (c.type === 'WHATSAPP_QR') await baileys.sendTyping(c.id, to);
    else if (c.type === 'WHATSAPP_CLOUD' && inboundExternalId)
      await cloud.markReadWithTyping(cloudConfig(c), inboundExternalId);
  } catch {
    /* typing indicators are cosmetic */
  }
}
