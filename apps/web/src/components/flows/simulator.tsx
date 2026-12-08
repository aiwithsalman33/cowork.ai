'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, List, RotateCcw, Send } from 'lucide-react';
import { escapeKind, initialState, step, type FlowAction, type RunState } from '@cowork/shared/flow-engine';
import type { FallbackConfig } from '@cowork/shared/flow-fallback';
import type { FallbackPolicy, FlowGraph, RunStatus } from '@cowork/shared/flows';
import { IconButton } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type Opt = { id: string; title: string; description?: string };
type Line =
  | { from: 'bot'; text: string; buttons?: Opt[]; list?: { button: string; rows: Opt[] }; media?: string }
  | { from: 'me'; text: string }
  | { from: 'info'; text: string };
type Style = 'whatsapp' | 'telegram';

function toLines(actions: FlowAction[]): Line[] {
  const out: Line[] = [];
  for (const a of actions) {
    if (a.kind === 'text') out.push({ from: 'bot', text: a.text });
    else if (a.kind === 'buttons') out.push({ from: 'bot', text: a.text, buttons: a.buttons });
    else if (a.kind === 'list')
      out.push({ from: 'bot', text: a.text, list: { button: a.button, rows: a.rows } });
    else if (a.kind === 'media')
      out.push({ from: 'bot', text: a.caption, media: `${a.mediaKind} · ${a.url}` });
    else if (a.kind === 'tag')
      out.push({ from: 'info', text: `${a.mode === 'add' ? 'Tag added' : 'Tag removed'}: ${a.tag}` });
    else
      out.push({
        from: 'info',
        text: `Lead saved: ${[a.name, a.phone, a.email].filter(Boolean).join(', ') || '(no details)'}`,
      });
  }
  return out;
}

const END_TEXT: Partial<Record<RunStatus, string>> = {
  COMPLETED: 'Flow finished',
  AI_HANDOFF: 'Your AI agent takes over from here',
  HANDED_OFF: 'Handed to your team · AI paused for 24 hours',
  FAILED: 'The flow stopped because of an error',
  CANCELLED: 'Flow stopped',
};

const THEME: Record<Style, { bg: string; me: string; chip: string; header: string; name: string }> = {
  whatsapp: {
    bg: 'bg-[#efeae2]',
    me: 'bg-[#d9fdd3]',
    chip: 'text-[#027eb5]',
    header: 'bg-[#008069] text-white',
    name: 'WhatsApp',
  },
  telegram: {
    bg: 'bg-[#c9d8e4]',
    me: 'bg-[#e1ffc7]',
    chip: 'text-[#2481cc]',
    header: 'bg-[#517da2] text-white',
    name: 'Telegram',
  },
};

const TEST_CONTACT = { name: 'Test customer', phone: '919800000000', contact_tags: '' };

/**
 * Phone-frame test chat. Runs the shared engine (the same code as the server) on the current
 * draft; nothing is sent.
 */
export function Simulator({
  graph,
  fallback,
  fallbackConfig,
  onActiveNode,
}: {
  graph: FlowGraph;
  fallback: FallbackPolicy;
  fallbackConfig?: Partial<FallbackConfig>;
  onActiveNode?: (key: string | null) => void;
}) {
  const [style, setStyle] = useState<Style>('whatsapp');
  const [lines, setLines] = useState<Line[]>([]);
  const [state, setState] = useState<RunState | null>(null);
  const [status, setStatus] = useState<RunStatus>('ACTIVE');
  const [text, setText] = useState('');
  const [openList, setOpenList] = useState<number | null>(null);
  const [showVars, setShowVars] = useState(true);
  const end = useRef<HTMLDivElement>(null);
  const t = THEME[style];

  const apply = useCallback(
    (st: RunState, input: { text: string; replyId?: string } | null, prefix: Line[] = []) => {
      let r = step(graph, st, input, { fallback, fallbackConfig });
      const extra: Line[] = [];
      let guard = 0;
      // a wait node resumes immediately in the test chat
      while (r.status === 'ACTIVE' && r.state.resumeAt && guard++ < 10) {
        extra.push(...toLines(r.actions), { from: 'info', text: '⏱ Wait skipped in test' });
        r = step(graph, r.state, null, { fallback, fallbackConfig, now: new Date(r.state.resumeAt) });
      }
      const out = [...prefix, ...extra, ...toLines(r.actions)];
      if (r.status !== 'ACTIVE') out.push({ from: 'info', text: END_TEXT[r.status] ?? r.status });
      setLines((l) => [...l, ...out]);
      setState(r.state);
      setStatus(r.status);
      onActiveNode?.(r.status === 'ACTIVE' ? r.state.nodeKey : null);
    },
    [graph, fallback, fallbackConfig, onActiveNode],
  );

  const restart = useCallback(() => {
    setLines([]);
    setOpenList(null);
    apply(initialState(graph, TEST_CONTACT), null);
  }, [apply, graph]);

  useEffect(() => {
    restart();
  }, [restart]);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [lines]);

  function send(input: { text: string; replyId?: string }) {
    if (!state) return;
    setOpenList(null);
    const me: Line = { from: 'me', text: input.text };
    if (status !== 'ACTIVE') {
      setLines((l) => [...l, me, { from: 'info', text: 'The flow has ended. Press restart to test again.' }]);
      return;
    }
    const esc = escapeKind(input.text);
    if (esc) {
      setLines((l) => [
        ...l,
        me,
        {
          from: 'info',
          text: esc === 'menu' ? 'Restarting…' : esc === 'human' ? END_TEXT.HANDED_OFF! : END_TEXT.CANCELLED!,
        },
      ]);
      if (esc === 'menu') apply(initialState(graph, TEST_CONTACT), null);
      else {
        setStatus(esc === 'human' ? 'HANDED_OFF' : 'CANCELLED');
        onActiveNode?.(null);
      }
      return;
    }
    apply(state, input, [me]);
  }

  const vars = Object.entries(state?.vars ?? {}).filter(([, v]) => v !== '');
  const lastBot = lines.reduce((acc, l, i) => (l.from === 'bot' ? i : acc), -1);

  return (
    <div className="flex h-full flex-col bg-surface-muted/60">
      <div className="flex items-center justify-between gap-2 px-3 py-2">
        <div
          className="inline-flex rounded-full border bg-white p-0.5 text-xs"
          role="tablist"
          aria-label="Chat style"
        >
          {(['whatsapp', 'telegram'] as const).map((s) => (
            <button
              key={s}
              type="button"
              role="tab"
              aria-selected={style === s}
              onClick={() => setStyle(s)}
              className={cn(
                'rounded-full px-3 py-1 font-medium',
                style === s ? 'bg-primary text-white' : 'text-muted-foreground',
              )}
            >
              {THEME[s].name}
            </button>
          ))}
        </div>
        <IconButton label="Restart test" size="sm" onClick={restart}>
          <RotateCcw />
        </IconButton>
      </div>

      <div className="mx-3 flex min-h-0 flex-1 flex-col overflow-hidden rounded-[28px] border-[6px] border-zinc-800 bg-white shadow-lg">
        <div className={cn('flex items-center gap-2 px-3 py-2 text-sm font-medium', t.header)}>
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/20 text-xs">
            AI
          </span>
          Your business
          <span className="ml-auto text-[10px] opacity-80">test · nothing is sent</span>
        </div>
        <div
          className={cn('flex-1 space-y-2 overflow-y-auto p-3 scrollbar-thin', t.bg)}
          role="log"
          aria-label="Test chat messages"
          aria-live="polite"
        >
          {lines.map((l, i) =>
            l.from === 'info' ? (
              <div key={i} className="text-center">
                <span className="rounded-full bg-white/80 px-2.5 py-0.5 text-[11px] text-muted-foreground">
                  {l.text}
                </span>
              </div>
            ) : l.from === 'me' ? (
              <div key={i} className="flex justify-end">
                <div
                  className={cn(
                    'max-w-[80%] whitespace-pre-wrap rounded-lg rounded-tr-none px-3 py-1.5 text-[13px] shadow-sm',
                    t.me,
                  )}
                >
                  {l.text}
                </div>
              </div>
            ) : (
              <div key={i} className="flex justify-start">
                <div className="max-w-[85%]">
                  <div className="whitespace-pre-wrap rounded-lg rounded-tl-none bg-white px-3 py-1.5 text-[13px] shadow-sm">
                    {l.media && (
                      <div className="mb-1 rounded bg-surface-muted px-2 py-3 text-center text-[11px] text-muted-foreground">
                        {l.media}
                      </div>
                    )}
                    {l.text}
                  </div>
                  {l.buttons && (
                    <div className="mt-1 grid gap-1">
                      {l.buttons.map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          disabled={i !== lastBot || status !== 'ACTIVE'}
                          onClick={() => send({ text: b.title, replyId: b.id })}
                          className={cn(
                            'rounded-lg bg-white px-3 py-1.5 text-center text-[13px] font-medium shadow-sm disabled:opacity-60',
                            t.chip,
                          )}
                        >
                          {b.title}
                        </button>
                      ))}
                    </div>
                  )}
                  {l.list && (
                    <div className="mt-1">
                      <button
                        type="button"
                        disabled={i !== lastBot || status !== 'ACTIVE'}
                        onClick={() => setOpenList(openList === i ? null : i)}
                        className={cn(
                          'flex w-full items-center justify-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-[13px] font-medium shadow-sm disabled:opacity-60',
                          t.chip,
                        )}
                      >
                        <List className="h-3.5 w-3.5" /> {l.list.button}
                      </button>
                      {openList === i && (
                        <div className="mt-1 overflow-hidden rounded-lg bg-white shadow-sm">
                          {l.list.rows.map((r) => (
                            <button
                              key={r.id}
                              type="button"
                              onClick={() => send({ text: r.title, replyId: r.id })}
                              className="block w-full border-b px-3 py-2 text-left text-[13px] last:border-b-0 hover:bg-surface-muted"
                            >
                              <span className="font-medium">{r.title}</span>
                              {r.description && (
                                <span className="block text-[11px] text-muted-foreground">
                                  {r.description}
                                </span>
                              )}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ),
          )}
          <div ref={end} />
        </div>
        <form
          className="flex items-center gap-2 border-t bg-white p-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim()) send({ text: text.trim() });
            setText('');
          }}
        >
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Type a reply…"
            maxLength={500}
            aria-label="Test reply"
            className="h-9 min-w-0 flex-1 rounded-full bg-surface-muted px-4 text-[13px] outline-none focus:ring-2 focus:ring-ring"
          />
          <IconButton label="Send" type="submit" size="sm">
            <Send />
          </IconButton>
        </form>
      </div>

      <div className="m-3 rounded-xl border bg-white">
        <button
          type="button"
          onClick={() => setShowVars((v) => !v)}
          className="flex w-full items-center justify-between px-3 py-2 text-xs font-semibold"
          aria-expanded={showVars}
        >
          Variables ({vars.length}){' '}
          <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', !showVars && '-rotate-90')} />
        </button>
        {showVars && (
          <dl className="max-h-32 overflow-y-auto px-3 pb-2 text-xs scrollbar-thin">
            {vars.length ? (
              vars.map(([k, v]) => (
                <div key={k} className="flex gap-2 border-t py-1">
                  <dt className="w-28 shrink-0 truncate font-mono text-muted-foreground">{k}</dt>
                  <dd className="min-w-0 truncate">{v}</dd>
                </div>
              ))
            ) : (
              <p className="py-1 text-muted-foreground">None yet.</p>
            )}
          </dl>
        )}
      </div>
    </div>
  );
}
