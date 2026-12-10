/**
 * Speech-to-text for customer voice notes, with the business's own saved AI key (no key → null).
 *
 * Providers that can transcribe, in order of preference (the agent's own provider goes first):
 *   groq   → whisper-large-v3        (fast, cheap, strong on Indian languages)
 *   openai → gpt-4o-mini-transcribe
 *   google → Gemini 2.5 Flash, asked to transcribe the audio
 * The language is detected from the audio, so mixed Tamil / Kannada / Malayalam / Hindi + English works.
 */
import { PROVIDERS, type ProviderId } from '@cowork/shared';
import { prisma } from '../db/client.js';
import { decrypt } from '../lib/crypto.js';
import { scrubSecrets } from '../lib/logger.js';
import { postJson } from './http.js';
import { LLMError } from './types.js';

export type SttProvider = 'groq' | 'openai' | 'google';
const ORDER: SttProvider[] = ['groq', 'openai', 'google'];

const OPENAI_STYLE: Record<'groq' | 'openai', { model: string; prompt?: string }> = {
  groq: { model: 'whisper-large-v3' },
  openai: {
    model: 'gpt-4o-mini-transcribe',
    prompt:
      'A customer voice message to a business. Speakers in India often mix English with Tamil, Kannada, Malayalam, Telugu or Hindi. Transcribe exactly what is said, in the language spoken.',
  },
};
const GEMINI_MODEL = 'gemini-2.5-flash';
const GEMINI_INSTRUCTION =
  'Transcribe this voice message exactly as spoken. Keep the original language(s): write Tamil, Kannada, Malayalam, Telugu, Hindi and other Indian languages in their own script, and keep English words in English. Do not translate, summarise or answer it. Output only the transcript. If there is no speech, output nothing.';

export interface Transcript {
  text: string;
  provider: SttProvider;
}

/** File extension the transcription APIs use to detect the format. */
function extFor(mime: string): string {
  const m = mime.toLowerCase();
  if (m.includes('ogg') || m.includes('opus')) return 'ogg';
  if (m.includes('mpeg') || m.includes('mp3')) return 'mp3';
  if (m.includes('mp4') || m.includes('m4a') || m.includes('aac')) return 'm4a';
  if (m.includes('webm')) return 'webm';
  if (m.includes('wav')) return 'wav';
  if (m.includes('amr')) return 'amr';
  return 'ogg';
}

/** The transcription-capable keys this business saved, best first. */
export async function sttKeys(userId: string): Promise<{ provider: SttProvider; apiKey: string }[]> {
  const [keys, agent] = await Promise.all([
    prisma.apiKey.findMany({
      where: { userId, provider: { in: ORDER } },
      select: { provider: true, encryptedKey: true },
    }),
    prisma.agent.findUnique({ where: { userId }, select: { provider: true } }),
  ]);
  const rank = (p: string) => (p === agent?.provider ? -1 : ORDER.indexOf(p as SttProvider));
  return keys
    .sort((a, b) => rank(a.provider) - rank(b.provider))
    .map((k) => ({ provider: k.provider as SttProvider, apiKey: decrypt(k.encryptedKey) }));
}

async function openAiStyle(
  provider: 'groq' | 'openai',
  apiKey: string,
  audio: { data: Buffer; mime: string },
): Promise<string> {
  const cfg = OPENAI_STYLE[provider];
  const form = new FormData();
  form.append(
    'file',
    new Blob([new Uint8Array(audio.data)], { type: audio.mime }),
    `voice.${extFor(audio.mime)}`,
  );
  form.append('model', cfg.model);
  form.append('response_format', 'json');
  form.append('temperature', '0');
  if (cfg.prompt) form.append('prompt', cfg.prompt);
  const res = await fetch(`${PROVIDERS[provider as ProviderId].baseUrl}/audio/transcriptions`, {
    method: 'POST',
    headers: { authorization: `Bearer ${apiKey}` },
    body: form,
    signal: AbortSignal.timeout(60_000),
  }).catch((err: unknown) => {
    throw new LLMError(`Network error contacting ${provider}: ${(err as Error).message}`, 0, true);
  });
  const body = await res.text();
  if (!res.ok) {
    throw new LLMError(
      `${provider} transcription failed (${res.status}): ${scrubSecrets(body).slice(0, 200)}`,
      res.status,
      res.status === 429 || res.status >= 500,
    );
  }
  return (JSON.parse(body) as { text?: string }).text ?? '';
}

async function gemini(apiKey: string, audio: { data: Buffer; mime: string }): Promise<string> {
  const url = `${PROVIDERS.google.baseUrl}/models/${GEMINI_MODEL}:generateContent`;
  const data = await postJson<{
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  }>(
    url,
    { 'x-goog-api-key': apiKey },
    {
      contents: [
        {
          role: 'user',
          parts: [
            { text: GEMINI_INSTRUCTION },
            {
              inline_data: {
                mime_type: audio.mime.split(';')[0],
                data: audio.data.toString('base64'),
              },
            },
          ],
        },
      ],
      generationConfig: { temperature: 0 },
    },
  );
  return (data.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('');
}

/** Transcribes with the first key (from sttKeys) that works; throws the last error if all fail. */
export async function transcribe(
  keys: { provider: SttProvider; apiKey: string }[],
  audio: { data: Buffer; mime: string },
): Promise<Transcript> {
  let lastErr: unknown = new Error('No transcription key');
  for (const k of keys) {
    try {
      const raw =
        k.provider === 'google'
          ? await gemini(k.apiKey, audio)
          : await openAiStyle(k.provider, k.apiKey, audio);
      return { text: raw.trim(), provider: k.provider };
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}
