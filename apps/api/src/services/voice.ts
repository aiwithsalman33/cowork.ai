/**
 * Customer voice notes (WhatsApp QR, WhatsApp Cloud, Telegram).
 *
 * The channel handler stores the message as "[voice message]" with a download reference in
 * Message.media ({ kind: 'audio', status: 'pending', ref }). The queue worker then downloads and
 * transcribes it with the business's own AI key, replaces the content with the transcript and keeps
 * only the outcome in media (the WhatsApp media key is dropped). The agent sees "[voice note] …"
 * and answers in the language that was spoken.
 */
import type { Channel, Prisma } from '@prisma/client';
import { env } from '../config.js';
import { prisma } from '../db/client.js';
import { logger, scrubSecrets } from '../lib/logger.js';
import { cloudConfig, telegramToken } from '../channels/index.js';
import { downloadAudio } from '../channels/baileys.js';
import * as cloud from '../channels/whatsapp-cloud.js';
import { fileUrl, VOICE_PLACEHOLDER, type AudioRef } from '../channels/telegram.js';
import { sttKeys, transcribe } from '../llm/transcribe.js';
import { logEvent } from './audit.js';

/** Telegram bots cannot download more than 20 MB; transcription APIs take up to 25 MB. */
export const MAX_AUDIO_BYTES = 20 * 1024 * 1024;
/** Longer recordings are not transcribed (cost and latency). */
export const MAX_AUDIO_SECONDS = 10 * 60;

export type AudioMedia =
  | { kind: 'audio'; status: 'pending'; ref: AudioRef }
  | { kind: 'audio'; status: 'done'; provider: string }
  | { kind: 'audio'; status: 'failed'; reason: string };

class VoiceSkip extends Error {
  constructor(readonly reason: 'too_long' | 'too_large' | 'no_stt_key' | 'no_speech') {
    super(reason);
  }
}

export function pendingAudioMedia(ref: AudioRef): Prisma.InputJsonValue {
  return { kind: 'audio', status: 'pending', ref } as unknown as Prisma.InputJsonValue;
}

export function audioOf(media: unknown): AudioMedia | null {
  const m = media as AudioMedia | null | undefined;
  return m && typeof m === 'object' && m.kind === 'audio' ? m : null;
}

/** A customer message as the model should read it. */
export function forModel(m: { content: string; media?: Prisma.JsonValue | null }): string {
  const a = audioOf(m.media);
  if (!a) return m.content;
  if (a.status === 'done') return `[voice note] ${m.content}`;
  return '[voice note that could not be transcribed]';
}

async function download(channel: Channel, ref: AudioRef): Promise<{ data: Buffer; mime: string }> {
  switch (ref.source) {
    case 'telegram': {
      const url = await fileUrl(telegramToken(channel), ref.fileId);
      const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
      if (!res.ok) throw new Error(`Telegram file download failed (${res.status})`);
      const data = Buffer.from(await res.arrayBuffer());
      if (data.length > MAX_AUDIO_BYTES) throw new VoiceSkip('too_large');
      return { data, mime: ref.mime ?? 'audio/ogg' };
    }
    case 'cloud':
      return cloud.downloadMedia(cloudConfig(channel), ref.mediaId, MAX_AUDIO_BYTES);
    case 'baileys':
      return { data: await downloadAudio(ref, MAX_AUDIO_BYTES), mime: ref.mime ?? 'audio/ogg' };
  }
}

const NOTICE: Partial<Record<string, string>> = {
  no_stt_key:
    'A customer sent a voice note but it could not be transcribed: add a Groq, OpenAI or Google Gemini key in Agent Config → API Keys.',
  too_long: 'A customer sent a voice note longer than 10 minutes; it was not transcribed.',
  too_large: 'A customer sent a voice note larger than 20 MB; it was not transcribed.',
};

/**
 * Transcribes one message's voice note if it is still pending and returns the text the pipeline
 * should use from now on (the transcript, or the placeholder when transcription was not possible).
 * Safe to call twice: only the first call that finds it pending writes.
 */
export async function transcribeMessage(
  msg: {
    id: string;
    userId: string;
    conversationId: string;
    content: string;
    media: Prisma.JsonValue | null;
  },
  channel: Channel,
): Promise<string> {
  const a = audioOf(msg.media);
  if (!a || a.status !== 'pending') return msg.content;

  let media: AudioMedia;
  let text = msg.content;
  try {
    const ref = a.ref;
    if ('seconds' in ref && (ref.seconds ?? 0) > MAX_AUDIO_SECONDS) throw new VoiceSkip('too_long');
    if ('size' in ref && (ref.size ?? 0) > MAX_AUDIO_BYTES) throw new VoiceSkip('too_large');
    let result: { text: string; provider: string };
    if (env.LLM_FAKE) result = { text: 'Hello, I sent a voice note.', provider: 'fake' };
    else {
      // check for a usable key before downloading anything
      const keys = await sttKeys(msg.userId);
      if (!keys.length) throw new VoiceSkip('no_stt_key');
      result = await transcribe(keys, await download(channel, ref));
    }
    if (!result.text) throw new VoiceSkip('no_speech');
    text = result.text.slice(0, 4000);
    media = { kind: 'audio', status: 'done', provider: result.provider };
  } catch (err) {
    const reason = err instanceof VoiceSkip ? err.reason : 'error';
    media = { kind: 'audio', status: 'failed', reason };
    if (reason === 'error') {
      const detail = scrubSecrets((err as Error).message ?? String(err)).slice(0, 300);
      logger.warn({ messageId: msg.id, err: detail }, 'voice note transcription failed');
      await logEvent(msg.userId, 'WARN', 'voice.failed', `Could not transcribe a voice note: ${detail}`);
    } else if (NOTICE[reason]) {
      await logEvent(msg.userId, 'WARN', `voice.${reason}`, NOTICE[reason]!);
    }
  }

  const { count } = await prisma.message.updateMany({
    where: { id: msg.id, media: { path: ['status'], equals: 'pending' } },
    data: { content: text, media: media as unknown as Prisma.InputJsonValue },
  });
  if (!count) {
    // another worker got there first: use what it wrote
    const now = await prisma.message.findUnique({ where: { id: msg.id }, select: { content: true } });
    return now?.content ?? text;
  }
  if (media.status === 'done') {
    await prisma.conversation.updateMany({
      where: { id: msg.conversationId, lastMessage: VOICE_PLACEHOLDER },
      data: { lastMessage: `🎤 ${text}`.slice(0, 200) },
    });
  }
  return text;
}

/** Transcribes any voice notes in the conversation that are still pending, oldest first. */
export async function transcribePending(conversationId: string, channel: Channel): Promise<void> {
  const pending = await prisma.message.findMany({
    where: { conversationId, direction: 'IN', media: { path: ['status'], equals: 'pending' } },
    orderBy: { createdAt: 'asc' },
    take: 5,
    select: { id: true, userId: true, conversationId: true, content: true, media: true },
  });
  for (const m of pending) await transcribeMessage(m, channel);
}
