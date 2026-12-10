import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { audioRefOf, textOf } from '../src/channels/baileys.js';
import { normalizeUpdate, VOICE_PLACEHOLDER } from '../src/channels/telegram.js';
import { parseWebhook } from '../src/channels/whatsapp-cloud.js';
import { composeSystemPrompt } from '../src/llm/prompts/agent.js';
import { forModel } from '../src/services/voice.js';
import { encrypt, encryptJson } from '../src/lib/crypto.js';
import { getApp, prisma, signup } from './helpers.js';

interface Call {
  url: string;
  json?: Record<string, unknown>;
  form?: FormData;
}
const calls: Call[] = [];
let transcript = 'Naalaiku delivery irukka? Two kilo venum';

function json(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
}

beforeEach(() => {
  calls.length = 0;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const body = init?.body;
    const call: Call = { url };
    if (body instanceof FormData) call.form = body;
    else if (typeof body === 'string') call.json = JSON.parse(body);
    calls.push(call);
    if (/api\.telegram\.org\/bot[^/]+\/getFile/.test(url))
      return json({ ok: true, result: { file_path: 'voice/file_7.oga' } });
    if (/api\.telegram\.org\/file\/bot/.test(url))
      return new Response(new Uint8Array([79, 103, 103, 83, 1, 2, 3]), { status: 200 });
    if (/api\.openai\.com\/v1\/audio\/transcriptions/.test(url)) return json({ text: transcript });
    if (/api\.openai\.com\/v1\/chat\/completions/.test(url))
      return json({
        choices: [{ message: { content: 'Aama, naalaiku delivery irukku!' } }],
        usage: { prompt_tokens: 10, completion_tokens: 5 },
      });
    if (/api\.deepseek\.com/.test(url))
      return json({
        choices: [{ message: { content: 'Please type your message.' } }],
        usage: { prompt_tokens: 10, completion_tokens: 5 },
      });
    if (/api\.telegram\.org\/bot[^/]+\/(sendMessage|sendChatAction)/.test(url))
      return json({ ok: true, result: { message_id: 1 } });
    return new Response(JSON.stringify({ error: `unmocked ${url}` }), { status: 500 });
  });
});
afterEach(() => vi.restoreAllMocks());

async function tenant(provider: 'openai' | 'deepseek') {
  const s = await signup();
  const model = provider === 'openai' ? 'gpt-4.1-mini' : 'deepseek-chat';
  await prisma.apiKey.create({
    data: { userId: s.userId, provider, model, encryptedKey: encrypt('sk-test-123456789'), last4: '6789' },
  });
  await prisma.agent.update({ where: { userId: s.userId }, data: { provider, model } });
  const channel = await prisma.channel.create({
    data: {
      userId: s.userId,
      type: 'TELEGRAM',
      name: '@voice_bot',
      status: 'CONNECTED',
      webhookSecret: 'tg-voice-secret',
      encryptedConfig: encryptJson({ botToken: '123456:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghi' }),
    },
  });
  return { s, channel };
}

let updateId = 50_000;
function voiceUpdate() {
  updateId += 1;
  return {
    update_id: updateId,
    message: {
      message_id: updateId,
      date: Math.floor(Date.now() / 1000),
      chat: { id: 777001, type: 'private' },
      from: { id: 777001, first_name: 'Meena' },
      voice: { file_id: 'VOICE_FILE_1', duration: 4, mime_type: 'audio/ogg', file_size: 7 },
    },
  };
}

async function post(channelId: string, payload: unknown) {
  const app = await getApp();
  return app.inject({
    method: 'POST',
    url: `/webhooks/telegram/${channelId}`,
    headers: { 'x-telegram-bot-api-secret-token': 'tg-voice-secret' },
    payload: payload as object,
  });
}

describe('voice notes', () => {
  it('transcribes a Telegram voice note and the agent answers the words', async () => {
    transcript = 'Naalaiku delivery irukka? Two kilo venum';
    const { channel } = await tenant('openai');
    expect((await post(channel.id, voiceUpdate())).statusCode).toBe(200);

    const inbound = await prisma.message.findFirstOrThrow({
      where: { userId: channel.userId, direction: 'IN' },
    });
    expect(inbound.content).toBe(transcript);
    expect(inbound.status).toBe('REPLIED');
    // only the outcome is kept: no download reference once transcribed
    expect(inbound.media).toEqual({ kind: 'audio', status: 'done', provider: 'openai' });

    const stt = calls.find((c) => c.url.includes('/audio/transcriptions'));
    expect(stt?.form?.get('model')).toBe('gpt-4o-mini-transcribe');
    expect((stt?.form?.get('file') as File).name).toBe('voice.ogg');

    const chat = calls.find((c) => c.url.includes('/chat/completions'));
    const msgs = chat?.json?.messages as { role: string; content: string }[];
    expect(msgs.at(-1)).toEqual({ role: 'user', content: `[voice note] ${transcript}` });
    expect(msgs[0]!.content).toContain('Tanglish');

    const reply = calls.find((c) => c.url.includes('/sendMessage'));
    expect(reply?.json).toMatchObject({ chat_id: '777001', text: 'Aama, naalaiku delivery irukku!' });
  });

  it('without a key that can transcribe, the agent asks the customer to type', async () => {
    const { channel } = await tenant('deepseek');
    await post(channel.id, voiceUpdate());

    const inbound = await prisma.message.findFirstOrThrow({
      where: { userId: channel.userId, direction: 'IN' },
    });
    expect(inbound.content).toBe(VOICE_PLACEHOLDER);
    expect(inbound.media).toEqual({ kind: 'audio', status: 'failed', reason: 'no_stt_key' });
    expect(calls.some((c) => c.url.includes('/file/bot'))).toBe(false);

    const chat = calls.find((c) => c.url.includes('api.deepseek.com'));
    const msgs = chat?.json?.messages as { role: string; content: string }[];
    expect(msgs.at(-1)!.content).toBe('[voice note that could not be transcribed]');

    const log = await prisma.eventLog.findFirst({
      where: { userId: channel.userId, type: 'voice.no_stt_key' },
    });
    expect(log).not.toBeNull();
  });
});

describe('voice note parsing', () => {
  it('Telegram: voice without text becomes a placeholder with a file reference', () => {
    const n = normalizeUpdate(voiceUpdate() as never)!;
    expect(n.text).toBe(VOICE_PLACEHOLDER);
    expect(n.audio).toMatchObject({ source: 'telegram', fileId: 'VOICE_FILE_1', seconds: 4 });
  });

  it('WhatsApp Cloud: audio messages carry the media id', () => {
    const [n] = parseWebhook(
      {
        entry: [
          {
            changes: [
              {
                value: {
                  metadata: { phone_number_id: 'PN1' },
                  messages: [
                    {
                      from: '919800000001',
                      id: 'wamid.V1',
                      type: 'audio',
                      audio: { id: 'MEDIA1', mime_type: 'audio/ogg; codecs=opus', voice: true },
                    },
                  ],
                },
              },
            ],
          },
        ],
      },
      'PN1',
    );
    expect(n).toMatchObject({
      text: VOICE_PLACEHOLDER,
      audio: { source: 'cloud', mediaId: 'MEDIA1', mime: 'audio/ogg; codecs=opus' },
    });
  });

  it('WhatsApp QR: voice notes keep the download reference (media key as base64)', () => {
    const m = {
      message: {
        audioMessage: {
          url: 'https://mmg.whatsapp.net/v/abc',
          directPath: '/v/abc',
          mediaKey: new Uint8Array([1, 2, 3, 4]),
          mimetype: 'audio/ogg; codecs=opus',
          seconds: 6,
          ptt: true,
        },
      },
    };
    expect(textOf(m as never)).toBe(VOICE_PLACEHOLDER);
    expect(audioRefOf(m as never)).toMatchObject({
      source: 'baileys',
      directPath: '/v/abc',
      mediaKey: 'AQIDBA==',
      seconds: 6,
    });
  });

  it('labels voice notes for the model', () => {
    expect(forModel({ content: 'hi', media: null })).toBe('hi');
    expect(
      forModel({ content: 'vanakkam', media: { kind: 'audio', status: 'done', provider: 'groq' } }),
    ).toBe('[voice note] vanakkam');
    expect(
      forModel({ content: VOICE_PLACEHOLDER, media: { kind: 'audio', status: 'failed', reason: 'x' } }),
    ).toBe('[voice note that could not be transcribed]');
  });

  it('the prompt covers mixed Indian languages and voice notes', () => {
    const p = composeSystemPrompt({
      agent: {
        name: 'Asha',
        businessName: 'Shop',
        tone: 'friendly',
        language: 'Auto-detect',
        greeting: '',
        instructions: '',
        emojis: false,
        replyLength: 'short',
        businessDetails: '',
        productsServices: '',
        commonQuestions: '',
      },
      skills: [],
    });
    for (const word of ['Tamil', 'Kannada', 'Malayalam', 'Manglish', '[voice note]'])
      expect(p).toContain(word);
  });
});
