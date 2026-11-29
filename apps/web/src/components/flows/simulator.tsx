'use client';
import { useEffect, useRef, useState } from 'react';
import { RotateCcw, Send } from 'lucide-react';
import {
  escapeKind,
  initialState,
  step,
  type FallbackPolicy,
  type FlowAction,
  type FlowGraph,
  type RunState,
  type RunStatus,
} from '@cowork/shared';
import { Button, IconButton } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

type Line = { from: 'bot' | 'me' | 'info'; text: string; options?: { id: string; title: string }[] };

function toLines(actions: FlowAction[]): Line[] {
  return actions.map((a) => {
    if (a.kind === 'text') return { from: 'bot', text: a.text };
    if (a.kind === 'buttons') return { from: 'bot', text: a.text, options: a.buttons };
    if (a.kind === 'list') return { from: 'bot', text: a.text, options: a.rows };
    if (a.kind === 'media') return { from: 'bot', text: `[${a.mediaKind}] ${a.caption || a.url}` };
    return {
      from: 'info',
      text: `Lead saved: ${[a.name, a.phone, a.email].filter(Boolean).join(', ') || '(no details)'}`,
    };
  });
}

const END_TEXT: Partial<Record<RunStatus, string>> = {
  COMPLETED: 'Flow finished.',
  AI_HANDOFF: 'The AI agent takes over from here.',
  HANDED_OFF: 'Handed to your team. The AI stays quiet for 24 hours.',
  FAILED: 'The flow stopped because of an error.',
  CANCELLED: 'Flow stopped.',
};

/** Runs the same engine as the server, in the browser, against the current draft. */
export function Simulator({
  graph,
  fallback,
  onActiveNode,
}: {
  graph: FlowGraph;
  fallback: FallbackPolicy;
  onActiveNode?: (key: string | null) => void;
}) {
  const [lines, setLines] = useState<Line[]>([]);
  const [state, setState] = useState<RunState | null>(null);
  const [status, setStatus] = useState<RunStatus>('ACTIVE');
  const [text, setText] = useState('');
  const end = useRef<HTMLDivElement>(null);

  function apply(st: RunState, input: { text: string; replyId?: string } | null, prefix: Line[] = []) {
    const res = step(graph, st, input, { fallback });
    const extra: Line[] = [];
    // a wait node in the simulator resumes immediately
    let r = res;
    let guard = 0;
    while (r.status === 'ACTIVE' && r.state.resumeAt && guard++ < 10) {
      extra.push(...toLines(r.actions), { from: 'info', text: '⏱ (wait skipped in test)' });
      r = step(graph, r.state, null, { fallback, now: new Date(r.state.resumeAt) });
    }
    const out = [...prefix, ...extra, ...toLines(r.actions)];
    if (r.status !== 'ACTIVE') out.push({ from: 'info', text: END_TEXT[r.status] ?? r.status });
    setLines((l) => [...l, ...out]);
    setState(r.state);
    setStatus(r.status);
    onActiveNode?.(r.status === 'ACTIVE' ? r.state.nodeKey : null);
  }

  function restart() {
    setLines([]);
    apply(initialState(graph, { name: 'Test customer', phone: '' }), null);
  }

  useEffect(() => {
    restart();
  }, [graph, fallback]);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [lines]);

  function send(input: { text: string; replyId?: string }) {
    if (!state) return;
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
      if (esc === 'menu') apply(initialState(graph, { name: 'Test customer', phone: '' }), null);
      else setStatus(esc === 'human' ? 'HANDED_OFF' : 'CANCELLED');
      return;
    }
    apply(state, input, [me]);
  }

  const lastOptions = [...lines].reverse().find((l) => l.from === 'bot')?.options;

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b px-3 py-2">
        <span className="text-sm font-semibold">Test chat</span>
        <IconButton label="Restart test" size="sm" onClick={restart}>
          <RotateCcw />
        </IconButton>
      </div>
      <div className="flex-1 space-y-2 overflow-y-auto bg-[#efeae2] p-3 scrollbar-thin" aria-live="polite">
        {lines.map((l, i) =>
          l.from === 'info' ? (
            <div key={i} className="text-center text-[11px] text-muted-foreground">
              {l.text}
            </div>
          ) : (
            <div key={i} className={`flex ${l.from === 'me' ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-[85%] whitespace-pre-wrap rounded-lg px-3 py-1.5 text-sm shadow-sm ${l.from === 'me' ? 'bg-[#d9fdd3]' : 'bg-white'}`}
              >
                {l.text}
              </div>
            </div>
          ),
        )}
        <div ref={end} />
      </div>
      {status === 'ACTIVE' && lastOptions && state?.waiting && (
        <div className="flex flex-wrap gap-1 border-t p-2">
          {lastOptions.map((o) => (
            <Button
              key={o.id}
              size="sm"
              variant="outline"
              onClick={() => send({ text: o.title, replyId: o.id })}
            >
              {o.title}
            </Button>
          ))}
        </div>
      )}
      <form
        className="flex gap-2 border-t p-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) send({ text: text.trim() });
          setText('');
        }}
      >
        <Input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Type a reply…"
          maxLength={500}
          aria-label="Test reply"
        />
        <IconButton label="Send" type="submit">
          <Send />
        </IconButton>
      </form>
    </div>
  );
}
