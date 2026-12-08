import { describe, expect, it } from 'vitest';
import type { MessageDTO } from '@cowork/shared/types';
import { mergeThread, pollInterval, prependPage, type Thread, type ThreadDelta } from '../src/lib/thread';

const msg = (id: string, minute: number, extra: Partial<MessageDTO> = {}): MessageDTO => ({
  id,
  direction: 'IN',
  role: 'USER',
  content: id,
  status: 'RECEIVED',
  error: null,
  createdAt: new Date(Date.UTC(2026, 11, 8, 10, minute)).toISOString(),
  ...extra,
});

const base = (messages: MessageDTO[]): Thread => ({
  conversation: { id: 'c1' } as Thread['conversation'],
  summary: '',
  contact: { profile: {}, summary: '', tags: [], firstSeenAt: '', lead: null },
  messages,
  hasMore: true,
  flow: { run: null, aiPausedUntil: null },
  lastInboundAt: null,
});
const delta = (
  messages: MessageDTO[],
  updates: MessageDTO[] = [],
  extra: Partial<ThreadDelta> = {},
): ThreadDelta => {
  const { hasMore: _h, ...rest } = base(messages);
  return { ...rest, updates, ...extra };
};

describe('mergeThread (F5/B6)', () => {
  it('appends new messages and keeps the loaded history', () => {
    const t = mergeThread(base([msg('a', 1), msg('b', 2)]), delta([msg('c', 3)]));
    expect(t.messages.map((m) => m.id)).toEqual(['a', 'b', 'c']);
    expect(t.hasMore).toBe(true);
  });

  it('replaces messages whose delivery status changed', () => {
    const out = msg('b', 2, { direction: 'OUT', role: 'OWNER', status: 'PROCESSING' });
    const t = mergeThread(
      base([msg('a', 1), out]),
      delta([], [{ ...out, status: 'FAILED', error: 'Not on WhatsApp' }]),
    );
    expect(t.messages[1]).toMatchObject({ id: 'b', status: 'FAILED', error: 'Not on WhatsApp' });
    expect(t.messages).toHaveLength(2);
  });

  it('inserts a message that was saved a moment late, in time order, without duplicates', () => {
    const t = mergeThread(base([msg('a', 1), msg('c', 3)]), delta([msg('c', 3)], [msg('b', 2), msg('c', 3)]));
    expect(t.messages.map((m) => m.id)).toEqual(['a', 'b', 'c']);
  });

  it('ignores updates older than what is on screen (they belong to unloaded history)', () => {
    const t = mergeThread(base([msg('m', 30)]), delta([], [msg('old', 1)]));
    expect(t.messages.map((m) => m.id)).toEqual(['m']);
  });

  it('refreshes the conversation, customer and flow details', () => {
    const t = mergeThread(
      base([msg('a', 1)]),
      delta([], [], {
        contact: { profile: {}, summary: 'likes cake', tags: ['vip'], firstSeenAt: '', lead: null },
        flow: { run: null, aiPausedUntil: '2026-12-08T12:00:00.000Z' },
      }),
    );
    expect(t.contact.tags).toEqual(['vip']);
    expect(t.flow.aiPausedUntil).toBe('2026-12-08T12:00:00.000Z');
  });

  it('a reset replaces everything', () => {
    const t = mergeThread(base([msg('a', 1)]), delta([msg('z', 50)], [], { reset: true, hasMore: true }));
    expect(t.messages.map((m) => m.id)).toEqual(['z']);
    expect(t).not.toHaveProperty('updates');
  });
});

describe('prependPage / pollInterval', () => {
  it('prepends an earlier page', () => {
    const t = prependPage(base([msg('c', 3)]), { messages: [msg('a', 1), msg('b', 2)], hasMore: false });
    expect(t.messages.map((m) => m.id)).toEqual(['a', 'b', 'c']);
    expect(t.hasMore).toBe(false);
  });

  it('polls every 5 s while active and every 15 s after 2 quiet minutes', () => {
    expect(pollInterval(1_000_000, 1_000_000 + 119_000)).toBe(5_000);
    expect(pollInterval(1_000_000, 1_000_000 + 121_000)).toBe(15_000);
  });
});
