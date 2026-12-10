'use client';
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  Bot,
  Brain,
  Check,
  CheckCheck,
  Clock,
  LayoutTemplate,
  MessagesSquare,
  Mic,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Search,
  Send,
  Smile,
  Tag,
  UserPlus,
  Workflow,
  Wrench,
} from 'lucide-react';
import type { ConversationDTO, MessageDTO } from '@cowork/shared/types';
import { Button, IconButton } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar, EmptyState, Skeleton } from '@/components/ui/misc';
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { ChannelIcon, CHANNEL_LABEL } from '@/components/channel-badge';
import { SendTemplateDialog } from '@/components/send-template-dialog';
import { InboxFlowPanel } from '@/components/flows/inbox-flow-panel';
import { ApiError, get, patch, post } from '@/lib/api';
import { mergeThread, pollInterval, prependPage, type Thread, type ThreadDelta } from '@/lib/thread';
import { useAction } from '@/lib/hooks';
import { cn, timeAgo } from '@/lib/utils';

type Filter = 'ALL' | 'TELEGRAM' | 'WHATSAPP';

const EMOJI = [
  '🙂',
  '😊',
  '🙏',
  '👍',
  '👋',
  '🎉',
  '❤️',
  '✅',
  '📦',
  '🚚',
  '⏰',
  '📍',
  '💳',
  '🎂',
  '🛍️',
  '😅',
];

function displayName(c: ConversationDTO) {
  return c.contact.name ?? (c.contact.phone ? `+${c.contact.phone}` : c.contact.externalId);
}

function dayLabel(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const y = new Date(today);
  y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === y.toDateString()) return 'Yesterday';
  return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
}
const time = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

function Bubble({ m }: { m: MessageDTO }) {
  const out = m.direction === 'OUT';
  const kind = !out
    ? 'customer'
    : m.role === 'OWNER'
      ? 'owner'
      : m.flow
        ? 'flow'
        : m.role === 'SYSTEM'
          ? 'system'
          : 'ai';
  if (kind === 'system')
    return (
      <div className="flex justify-center">
        <div className="max-w-[80%] whitespace-pre-wrap rounded-xl bg-white/80 px-3 py-1.5 text-center text-xs text-muted-foreground shadow-sm">
          <span className="font-semibold">Boss Mode · </span>
          {m.content}
        </div>
      </div>
    );
  const style = {
    customer: 'rounded-tl-sm bg-white',
    ai: 'rounded-tr-sm bg-[#e7f8ee]',
    owner: 'rounded-tr-sm bg-primary text-white',
    flow: 'rounded-tr-sm bg-violet-50 ring-1 ring-violet-100',
  }[kind];
  const label = { customer: null, ai: 'AI', owner: 'You', flow: 'Flow' }[kind];
  return (
    <div className={cn('flex', out ? 'justify-end' : 'justify-start')}>
      <div
        className={cn(
          'max-w-[85%] rounded-2xl px-3.5 py-2 text-[14px] shadow-[0_1px_1px_rgba(15,31,22,0.06)] sm:max-w-[70%]',
          style,
        )}
      >
        {label && (
          <div
            className={cn(
              'mb-0.5 flex items-center gap-1 text-[11px] font-semibold',
              kind === 'owner' ? 'text-white/80' : kind === 'flow' ? 'text-violet-700' : 'text-primary',
            )}
          >
            {kind === 'ai' ? (
              <Bot className="h-3 w-3" />
            ) : kind === 'flow' ? (
              <Workflow className="h-3 w-3" />
            ) : null}
            {label}
          </div>
        )}
        {m.voice && (
          <div className="mb-0.5 flex items-center gap-1 text-[11px] font-semibold text-muted-foreground">
            <Mic className="h-3 w-3" />
            {m.voice === 'done'
              ? 'Voice note · transcribed'
              : m.voice === 'failed'
                ? 'Voice note · could not transcribe'
                : 'Voice note · transcribing…'}
          </div>
        )}
        <div className="whitespace-pre-wrap break-words">{m.content}</div>
        {m.toolCalls?.length ? (
          <div className="mt-1 flex flex-wrap gap-1">
            {m.toolCalls.map((t) => (
              <Badge key={t.name} variant={t.ok ? 'secondary' : 'destructive'} className="py-0 text-[10px]">
                <Wrench /> {t.name.replace(/_/g, ' ')}
              </Badge>
            ))}
          </div>
        ) : null}
        {out && m.status === 'FAILED' && m.error && (
          <div className="mt-1.5 rounded-lg bg-red-50 px-2 py-1 text-[11px] leading-snug text-red-700">
            {m.error}
          </div>
        )}
        <div
          className={cn(
            'mt-0.5 flex items-center justify-end gap-1 text-[10.5px]',
            kind === 'owner' ? 'text-white/75' : 'text-muted-foreground',
          )}
        >
          {time(m.createdAt)}
          {out &&
            (m.status === 'FAILED' ? (
              <span className="font-semibold text-red-600" title={m.error ?? undefined}>
                ! Not delivered
              </span>
            ) : m.status === 'PROCESSING' ? (
              <Clock className="h-3 w-3" aria-label="Sending" />
            ) : m.status === 'SENT' ? (
              <CheckCheck className="h-3.5 w-3.5" aria-label="Delivered" />
            ) : (
              <Check className="h-3.5 w-3.5" aria-label="Sent" />
            ))}
        </div>
      </div>
    </div>
  );
}

function ProfilePanel({
  data,
  conversationId,
  onClose,
}: {
  data: Thread;
  conversationId: string;
  onClose: () => void;
}) {
  const c = data.conversation;
  const facts = Object.entries(data.contact.profile ?? {});
  const block = useAction((blocked: boolean) => patch(`/contacts/${c.contact.id}`, { blocked }), {
    success: (r: unknown) =>
      (r as { blocked: boolean }).blocked
        ? 'Customer blocked: the agent will not reply to them'
        : 'Customer unblocked',
    invalidate: [['thread', conversationId], ['conversations']],
  });
  const lead = data.contact.lead;
  return (
    <aside
      className="flex h-full w-full flex-col overflow-y-auto border-l bg-white scrollbar-thin lg:w-80"
      aria-label="Customer"
    >
      <div className="flex items-center justify-between px-5 pt-4">
        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Customer</span>
        <IconButton label="Close panel" size="sm" onClick={onClose}>
          <PanelRightClose />
        </IconButton>
      </div>
      <div className="flex flex-col items-center px-5 pb-5 pt-2 text-center">
        <Avatar name={displayName(c)} className="h-16 w-16 text-lg" />
        <div className="mt-3 font-display text-lg font-semibold">{displayName(c)}</div>
        <div className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
          <ChannelIcon type={c.channelType} className="h-3.5 w-3.5" /> {CHANNEL_LABEL[c.channelType]} ·{' '}
          {c.channelName}
        </div>
        <div className="mt-1 text-xs text-muted-foreground">
          Customer since{' '}
          {new Date(data.contact.firstSeenAt).toLocaleDateString('en-IN', {
            month: 'short',
            year: 'numeric',
          })}
        </div>
      </div>
      <div className="grid gap-6 border-t px-5 py-5">
        <section>
          <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
            <Tag className="h-3.5 w-3.5" /> Tags
          </h3>
          {data.contact.tags?.length ? (
            <div className="flex flex-wrap gap-1.5">
              {data.contact.tags.map((t) => (
                <span
                  key={t}
                  className="rounded-full bg-primary-tint px-2.5 py-0.5 text-xs font-medium text-primary"
                >
                  {t}
                </span>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              No tags. Flows can add them with a Tag contact step.
            </p>
          )}
        </section>
        <InboxFlowPanel conversationId={conversationId} data={data.flow} />
        <section>
          <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
            <Brain className="h-3.5 w-3.5" /> What the agent remembers
          </h3>
          {data.contact.summary && <p className="mb-2 text-sm">{data.contact.summary}</p>}
          {facts.length > 0 && (
            <dl className="grid gap-1.5 text-sm">
              {facts.map(([k, v]) => (
                <div key={k} className="flex gap-2">
                  <dt className="w-24 shrink-0 capitalize text-muted-foreground">{k.replace(/_/g, ' ')}</dt>
                  <dd className="min-w-0">{String(v)}</dd>
                </div>
              ))}
            </dl>
          )}
          {data.summary && (
            <p className="mt-2 rounded-xl bg-surface-muted p-3 text-sm text-muted-foreground">
              {data.summary}
            </p>
          )}
          {!data.contact.summary && !facts.length && !data.summary && (
            <p className="text-sm text-muted-foreground">Nothing learned yet.</p>
          )}
        </section>
        <section>
          <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
            <UserPlus className="h-3.5 w-3.5" /> Lead
          </h3>
          {lead ? (
            <dl className="grid gap-1.5 rounded-xl bg-surface-muted p-3 text-sm">
              {[
                ['Name', lead.name],
                ['Phone', lead.phone],
                ['Email', lead.email],
                ['Interest', lead.interest],
                ['Notes', lead.notes],
              ]
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <div key={k} className="flex gap-2">
                    <dt className="w-16 shrink-0 text-muted-foreground">{k}</dt>
                    <dd className="min-w-0 break-words">{v}</dd>
                  </div>
                ))}
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground">Not a lead yet.</p>
          )}
        </section>
        <Button
          variant="outline"
          className={cn('justify-self-start', !c.contact.blocked && 'text-red-600 hover:bg-red-50')}
          loading={block.isPending}
          onClick={() => block.mutate(!c.contact.blocked)}
        >
          <Ban /> {c.contact.blocked ? 'Unblock customer' : 'Block customer'}
        </Button>
      </div>
    </aside>
  );
}

function ThreadView({ id, onBack }: { id: string; onBack: () => void }) {
  const qc = useQueryClient();
  const scroller = useRef<HTMLDivElement>(null);
  const [text, setText] = useState('');
  const [picking, setPicking] = useState(false);
  const [panel, setPanel] = useState(true);
  // F5/B6: the first page is the newest 50 messages; every poll after that only asks for what is new
  // (plus delivery-status changes and the side panel's details), every 5 s, or 15 s after 2 quiet minutes
  const lastActivity = useRef(Date.now());
  const firstPage = () => get<Thread>(`/conversations/${id}/messages?limit=50`);
  const { data, isLoading } = useQuery({
    queryKey: ['thread', id],
    queryFn: async () => {
      const prev = qc.getQueryData<Thread>(['thread', id]);
      const last = prev?.messages.at(-1)?.id;
      if (!prev || !last) return firstPage();
      try {
        const delta = await get<ThreadDelta>(
          `/conversations/${id}/messages?after=${encodeURIComponent(last)}`,
        );
        if (delta.messages.length || delta.reset) lastActivity.current = Date.now();
        // merge into what is on screen now: "Load earlier" may have prepended a page meanwhile
        return mergeThread(qc.getQueryData<Thread>(['thread', id]) ?? prev, delta);
      } catch (err) {
        if (err instanceof ApiError && err.status === 400) return firstPage();
        throw err;
      }
    },
    refetchInterval: () => pollInterval(lastActivity.current),
  });
  const refresh = () => {
    lastActivity.current = Date.now();
    qc.invalidateQueries({ queryKey: ['thread', id] });
    qc.invalidateQueries({ queryKey: ['conversations'] });
  };
  const reply = useAction((t: string) => post(`/conversations/${id}/reply`, { text: t }), {
    onSuccess: () => {
      setText('');
      refresh();
    },
  });
  // "Load earlier": prepend the previous 50 and keep the scroll position where the reader was
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const keepScroll = useRef<number | null>(null);
  const loadEarlier = async () => {
    const first = data?.messages[0];
    if (!first || loadingEarlier) return;
    setLoadingEarlier(true);
    try {
      const page = await get<{ messages: MessageDTO[]; hasMore: boolean }>(
        `/conversations/${id}/messages?before=${encodeURIComponent(first.id)}&limit=50`,
      );
      const el = scroller.current;
      keepScroll.current = el ? el.scrollHeight - el.scrollTop : null;
      qc.setQueryData<Thread>(['thread', id], (prev) => (prev ? prependPage(prev, page) : prev));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not load earlier messages');
    } finally {
      setLoadingEarlier(false);
    }
  };
  const firstId = data?.messages[0]?.id;
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && keepScroll.current !== null) {
      el.scrollTop = el.scrollHeight - keepScroll.current;
      keepScroll.current = null;
    }
  }, [firstId]);
  // Braces matter: newer browsers return a Promise from scroll methods, and React would call it as a cleanup.
  const lastId = data?.messages.at(-1)?.id;
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lastId]);
  useEffect(() => {
    if (window.matchMedia('(max-width: 1279px)').matches) setPanel(false);
  }, []);

  const groups = useMemo(() => {
    const out: { day: string; items: MessageDTO[] }[] = [];
    for (const m of data?.messages ?? []) {
      const day = dayLabel(m.createdAt);
      if (out.at(-1)?.day !== day) out.push({ day, items: [] });
      out.at(-1)!.items.push(m);
    }
    return out;
  }, [data?.messages]);

  if (isLoading || !data)
    return (
      <div className="flex-1 space-y-3 p-6">
        <Skeleton className="h-10 w-1/2" />
        <Skeleton className="ml-auto h-14 w-2/3" />
        <Skeleton className="h-14 w-2/3" />
      </div>
    );
  const c = data.conversation;
  const isApi = c.channelType === 'WHATSAPP_CLOUD';
  // the newest customer message overall, also when it is older than the loaded page
  const lastInAt = data.lastInboundAt;
  const windowClosed = isApi && (!lastInAt || Date.now() - new Date(lastInAt).getTime() > 24 * 3_600_000);
  const offline = c.channelStatus !== 'CONNECTED' && !isApi;
  const submit = () => {
    if (text.trim() && !reply.isPending) reply.mutate(text.trim());
  };

  return (
    <div className="relative flex min-h-0 min-w-0 flex-1">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-3 border-b bg-white px-4 py-3">
          <IconButton label="Back to conversations" size="sm" className="md:hidden" onClick={onBack}>
            <ArrowLeft />
          </IconButton>
          <Avatar name={displayName(c)} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 truncate font-semibold">
              {displayName(c)}
              {c.contact.blocked && <Badge variant="destructive">Blocked</Badge>}
            </div>
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <ChannelIcon type={c.channelType} className="h-3 w-3" /> {CHANNEL_LABEL[c.channelType]}
              {c.contact.phone ? ` · +${c.contact.phone}` : ''}
            </div>
          </div>
          {!panel && (
            <IconButton label="Show customer details" size="sm" onClick={() => setPanel(true)}>
              <PanelRightOpen />
            </IconButton>
          )}
        </div>
        <div
          ref={scroller}
          className="min-h-0 flex-1 overflow-y-auto bg-[#f3f6f2] px-4 py-4 scrollbar-thin sm:px-8"
          style={{
            backgroundImage: 'radial-gradient(rgba(21,128,61,0.05) 1px, transparent 1px)',
            backgroundSize: '18px 18px',
          }}
        >
          {data.hasMore && (
            <div className="flex justify-center pb-2">
              <Button variant="outline" size="sm" loading={loadingEarlier} onClick={() => void loadEarlier()}>
                Load earlier messages
              </Button>
            </div>
          )}
          {groups.map((g) => (
            <div key={g.day} className="space-y-2">
              <div className="sticky top-0 z-10 flex justify-center py-2">
                <span className="rounded-full bg-white px-3 py-1 text-[11px] font-medium text-muted-foreground shadow-sm">
                  {g.day}
                </span>
              </div>
              {g.items.map((m) => (
                <Bubble key={m.id} m={m} />
              ))}
            </div>
          ))}
        </div>
        {(offline || windowClosed) && (
          <p className="flex items-center gap-2 border-t bg-amber-50 px-4 py-2 text-xs text-amber-900">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            {offline ? (
              <span>
                This channel is not connected, so messages can’t be sent.{' '}
                <Link href="/integrations" className="font-semibold underline">
                  Reconnect
                </Link>
              </span>
            ) : (
              'More than 24 hours since this customer’s last message: WhatsApp only delivers approved templates now.'
            )}
          </p>
        )}
        <form
          className="flex shrink-0 items-end gap-2 border-t bg-white p-3"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <IconButton label="Insert emoji" type="button">
                <Smile />
              </IconButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="grid w-56 grid-cols-8 gap-1 p-2">
              {EMOJI.map((e) => (
                <button
                  key={e}
                  type="button"
                  className="rounded p-1 text-lg hover:bg-surface-muted"
                  onClick={() => setText((t) => t + e)}
                  aria-label={`Insert ${e}`}
                >
                  {e}
                </button>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          {isApi && (
            <IconButton
              label="Send a template"
              type="button"
              onClick={() => setPicking(true)}
              className={windowClosed ? 'text-primary' : undefined}
            >
              <LayoutTemplate />
            </IconButton>
          )}
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-label="Message"
            placeholder={offline ? 'Channel offline' : 'Type a message'}
            className="max-h-36 min-h-10 flex-1 resize-none rounded-2xl bg-surface-muted px-4 py-2.5 text-[14px] outline-none [field-sizing:content] focus:ring-2 focus:ring-ring"
            rows={1}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                submit();
              }
            }}
          />
          <Button
            type="submit"
            size="icon"
            className="h-10 w-10 shrink-0 rounded-full"
            loading={reply.isPending}
            disabled={!text.trim() || offline}
            aria-label="Send"
          >
            {!reply.isPending && <Send />}
          </Button>
        </form>
        {picking && (
          <SendTemplateDialog
            conversationId={id}
            channelId={c.channelId}
            onClose={() => setPicking(false)}
            onSent={refresh}
          />
        )}
      </div>
      {panel && (
        <div className="absolute inset-0 z-20 flex justify-end bg-black/20 xl:static xl:z-auto xl:bg-transparent">
          <ProfilePanel data={data} conversationId={id} onClose={() => setPanel(false)} />
        </div>
      )}
    </div>
  );
}

function Inbox() {
  const params = useSearchParams();
  const router = useRouter();
  const selected = params.get('id');
  const qc = useQueryClient();
  const [composing, setComposing] = useState(false);
  const [filter, setFilter] = useState<Filter>('ALL');
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setDebounced(search), 300);
    return () => clearTimeout(t);
  }, [search]);
  const { data, isLoading } = useQuery({
    queryKey: ['conversations', filter, debounced],
    queryFn: () =>
      get<{ conversations: ConversationDTO[] }>(
        `/conversations?channel=${filter}${debounced ? `&search=${encodeURIComponent(debounced)}` : ''}`,
      ),
    refetchInterval: 10_000,
  });
  const select = (id: string | null) =>
    router.replace(id ? `/conversations?id=${id}` : '/conversations', { scroll: false });

  return (
    <div className="-mx-4 -mb-16 -mt-8 flex h-[calc(100dvh-3.5rem)] min-h-[480px] overflow-hidden border-t bg-white sm:-mx-6 lg:-mx-10">
      <div
        className={cn('flex w-full flex-col border-r md:w-[340px] md:shrink-0', selected && 'hidden md:flex')}
      >
        <div className="space-y-3 px-4 pb-3 pt-4">
          <div className="flex items-center justify-between">
            <h1 className="font-display text-xl font-semibold">Chats</h1>
            <IconButton label="New message" onClick={() => setComposing(true)}>
              <Plus />
            </IconButton>
          </div>
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, phone or message"
              aria-label="Search conversations"
              className="h-10 w-full rounded-full bg-surface-muted pl-10 pr-4 text-sm outline-none focus:ring-2 focus:ring-ring"
            />
          </div>
          <div className="flex gap-1.5" role="tablist" aria-label="Filter by channel">
            {(['ALL', 'WHATSAPP', 'TELEGRAM'] as Filter[]).map((f) => (
              <button
                key={f}
                type="button"
                role="tab"
                aria-selected={filter === f}
                onClick={() => setFilter(f)}
                className={cn(
                  'rounded-full px-3.5 py-1 text-xs font-medium transition-colors',
                  filter === f
                    ? 'bg-primary-tint text-primary ring-1 ring-primary/20'
                    : 'bg-surface-muted text-muted-foreground hover:text-foreground',
                )}
              >
                {f === 'ALL' ? 'All' : f === 'TELEGRAM' ? 'Telegram' : 'WhatsApp'}
              </button>
            ))}
          </div>
        </div>
        <div className="flex-1 overflow-y-auto scrollbar-thin">
          {isLoading ? (
            <div className="space-y-2 p-3">
              {Array.from({ length: 7 }).map((_, i) => (
                <Skeleton key={i} className="h-16 rounded-xl" />
              ))}
            </div>
          ) : !data?.conversations.length ? (
            <p className="p-8 text-center text-sm text-muted-foreground">
              No conversations{debounced ? ' match your search' : ' yet'}.
            </p>
          ) : (
            <ul>
              {data.conversations.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => select(c.id)}
                    className={cn(
                      'flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-muted',
                      selected === c.id && 'bg-primary-tint hover:bg-primary-tint',
                    )}
                  >
                    <div className="relative">
                      <Avatar name={displayName(c)} />
                      <span className="absolute -bottom-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-white ring-1 ring-border">
                        <ChannelIcon type={c.channelType} className="h-2.5 w-2.5" />
                      </span>
                    </div>
                    <div className="min-w-0 flex-1 border-b border-border/60 pb-3">
                      <div className="flex items-baseline justify-between gap-2">
                        <span
                          className={cn(
                            'truncate text-[14px]',
                            c.needsReply ? 'font-semibold' : 'font-medium',
                          )}
                        >
                          {displayName(c)}
                        </span>
                        <span
                          className={cn(
                            'shrink-0 text-[11px]',
                            c.needsReply ? 'font-semibold text-primary' : 'text-muted-foreground',
                          )}
                        >
                          {timeAgo(c.lastMessageAt)}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-2">
                        <p
                          className={cn(
                            'min-w-0 flex-1 truncate text-[13px]',
                            c.needsReply ? 'text-foreground' : 'text-muted-foreground',
                          )}
                        >
                          {c.lastMessage}
                        </p>
                        {c.flowActive && (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-violet-50 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700">
                            <Workflow className="h-2.5 w-2.5" /> Flow
                          </span>
                        )}
                        {c.needsReply && (
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full bg-primary"
                            aria-label="Waiting for a reply"
                          />
                        )}
                      </div>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <div className={cn('min-h-0 min-w-0 flex-1', selected ? 'flex' : 'hidden md:flex')}>
        {selected ? (
          <ThreadView key={selected} id={selected} onBack={() => select(null)} />
        ) : (
          <div className="flex flex-1 items-center justify-center bg-[#f3f6f2] p-6">
            <EmptyState
              icon={MessagesSquare}
              title="Pick a chat"
              description="WhatsApp and Telegram messages appear here as they arrive."
              className="border-0 bg-transparent"
            />
          </div>
        )}
      </div>
      {composing && (
        <SendTemplateDialog
          onClose={() => setComposing(false)}
          onSent={(newId) => {
            qc.invalidateQueries({ queryKey: ['conversations'] });
            select(newId);
          }}
        />
      )}
    </div>
  );
}

export default function ConversationsPage() {
  return (
    <Suspense>
      <Inbox />
    </Suspense>
  );
}
