'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  BookOpen,
  Bot,
  CheckCircle2,
  ChevronDown,
  Circle,
  KeyRound,
  MessagesSquare,
  Plug,
  RefreshCw,
  Send,
  TrendingDown,
  TrendingUp,
  UserPlus,
  Workflow,
  type LucideIcon,
} from 'lucide-react';
import type { DashboardDTO } from '@cowork/shared/types';
import { Button } from '@/components/ui/button';
import { Avatar, EmptyState, Skeleton } from '@/components/ui/misc';
import { ChannelIcon, CHANNEL_LABEL } from '@/components/channel-badge';
import { get, useMe } from '@/lib/hooks';
import { cn, formatNumber, timeAgo } from '@/lib/utils';

type Series = DashboardDTO['series'];
const sum = (s: Series, k: keyof Series[number], from: number, to: number) =>
  s.slice(from, to).reduce((n, d) => n + (d[k] as number), 0);

function delta(s: Series, k: keyof Series[number]) {
  const cur = sum(s, k, 23, 30);
  const prev = sum(s, k, 16, 23);
  if (!prev) return cur ? null : 0;
  return Math.round(((cur - prev) / prev) * 100);
}

function Spark({ data, k }: { data: Series; k: keyof Series[number] }) {
  return (
    <div className="h-10 w-full" aria-hidden>
      <ResponsiveContainer>
        <LineChart data={data.slice(-7)}>
          <Line
            type="monotone"
            dataKey={k}
            stroke="var(--primary)"
            strokeWidth={2}
            dot={false}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

function Ring({ used, limit }: { used: number; limit: number }) {
  const pct = limit ? Math.min(1, used / limit) : 0;
  const r = 18;
  const c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 44 44" className="h-11 w-11 -rotate-90" aria-hidden>
      <circle cx="22" cy="22" r={r} fill="none" stroke="var(--primary-tint)" strokeWidth="5" />
      <circle
        cx="22"
        cy="22"
        r={r}
        fill="none"
        stroke={pct > 0.9 ? 'var(--danger)' : 'var(--primary)'}
        strokeWidth="5"
        strokeLinecap="round"
        strokeDasharray={`${c * pct} ${c}`}
      />
    </svg>
  );
}

function Kpi({
  label,
  value,
  icon: Icon,
  d,
  children,
  hint,
}: {
  label: string;
  value: string;
  icon: LucideIcon;
  d?: number | null;
  children?: React.ReactNode;
  hint?: string;
}) {
  return (
    <div className="flex min-w-0 flex-col rounded-2xl border border-border/80 bg-surface p-5">
      <div className="flex items-center gap-2.5">
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-primary-tint text-primary">
          <Icon className="h-[18px] w-[18px]" strokeWidth={1.75} />
        </span>
        <span className="text-sm text-muted-foreground">{label}</span>
      </div>
      <div className="mt-4 flex items-end justify-between gap-3">
        <div>
          <div className="tabular font-display text-[28px] font-semibold leading-none">{value}</div>
          {hint ? (
            <div className="mt-2 text-xs text-muted-foreground">{hint}</div>
          ) : d === undefined ? null : (
            <div
              className={cn(
                'mt-2 inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium',
                d === null || d >= 0 ? 'text-primary' : 'text-danger',
              )}
            >
              {d === null ? (
                'New · last 7 days'
              ) : (
                <>
                  {d >= 0 ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
                  {d >= 0 ? '+' : ''}
                  {d}% · 7 days
                </>
              )}
            </div>
          )}
        </div>
        <div className="w-20 shrink-0">{children}</div>
      </div>
    </div>
  );
}

function ActivityChart({ data }: { data: Series }) {
  const fmt = (d: string) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  return (
    <section className="min-w-0 overflow-hidden rounded-2xl border border-border/80 bg-surface p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-semibold">Activity</h2>
          <p className="text-sm text-muted-foreground">Messages in and out, last 30 days</p>
        </div>
        <div className="flex items-center gap-4 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-primary" /> From customers
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-sky-500" /> Sent
          </span>
        </div>
      </div>
      <div className="h-64" role="img" aria-label="Messages per day for the last 30 days">
        <ResponsiveContainer>
          <AreaChart data={data} margin={{ left: -24, right: 8, top: 4 }}>
            <defs>
              <linearGradient id="gIn" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="var(--primary)" stopOpacity={0.22} />
                <stop offset="1" stopColor="var(--primary)" stopOpacity={0} />
              </linearGradient>
              <linearGradient id="gOut" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#0ea5e9" stopOpacity={0.18} />
                <stop offset="1" stopColor="#0ea5e9" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis
              dataKey="date"
              tickFormatter={fmt}
              tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
              axisLine={false}
              tickLine={false}
              interval={6}
            />
            <YAxis
              allowDecimals={false}
              tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              labelFormatter={(l) => fmt(String(l))}
              contentStyle={{ borderRadius: 12, border: '1px solid var(--border)', fontSize: 12 }}
            />
            <Area
              type="monotone"
              dataKey="messagesIn"
              name="From customers"
              stroke="var(--primary)"
              strokeWidth={2}
              fill="url(#gIn)"
              isAnimationActive={false}
            />
            <Area
              type="monotone"
              dataKey="messagesOut"
              name="Sent"
              stroke="#0ea5e9"
              strokeWidth={2}
              fill="url(#gOut)"
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}

function SetupChecklist({ d }: { d: DashboardDTO }) {
  const steps: { done: boolean; label: string; href: string; icon: LucideIcon }[] = [
    { done: d.checklist.channel, label: 'Connect a channel', href: '/integrations', icon: Plug },
    { done: d.checklist.aiKey, label: 'Add your AI key', href: '/agent?tab=keys', icon: KeyRound },
    { done: d.checklist.knowledge, label: 'Add knowledge', href: '/knowledge', icon: BookOpen },
    { done: d.checklist.flow, label: 'Create a flow', href: '/flows', icon: Workflow },
    { done: d.checklist.testMessage, label: 'Send a test message', href: '/integrations', icon: Send },
  ];
  const doneCount = steps.filter((s) => s.done).length;
  const complete = doneCount === steps.length;
  const [open, setOpen] = useState(!complete);
  return (
    <section className="rounded-2xl border border-border/80 bg-surface">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-4 px-6 py-5 text-left"
        aria-expanded={open}
      >
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-base font-semibold">
            {complete ? 'Your co-worker is all set' : 'Set up your co-worker'}
          </h2>
          <p className="text-sm text-muted-foreground">
            {doneCount} of {steps.length} done
          </p>
        </div>
        <div className="hidden h-2 w-40 overflow-hidden rounded-full bg-primary-tint sm:block" aria-hidden>
          <div
            className="h-full rounded-full bg-primary transition-all"
            style={{ width: `${(doneCount / steps.length) * 100}%` }}
          />
        </div>
        <ChevronDown
          className={cn('h-4 w-4 text-muted-foreground transition-transform', !open && '-rotate-90')}
        />
      </button>
      {open && (
        <ol className="grid gap-2 px-6 pb-6 sm:grid-cols-2 lg:grid-cols-5">
          {steps.map((s) => (
            <li key={s.label}>
              <Link
                href={s.href}
                className={cn(
                  'flex h-full items-center gap-3 rounded-xl px-3.5 py-3 text-sm transition-colors',
                  s.done ? 'bg-primary-tint text-primary' : 'bg-surface-muted hover:bg-primary-tint',
                )}
              >
                {s.done ? (
                  <CheckCircle2 className="h-5 w-5 shrink-0" />
                ) : (
                  <Circle className="h-5 w-5 shrink-0 text-muted-foreground" />
                )}
                <span className={cn('font-medium', s.done && 'line-through decoration-primary/40')}>
                  {s.label}
                </span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export default function DashboardPage() {
  const { data: me } = useMe();
  const { data: d, isLoading } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => get<DashboardDTO>('/dashboard'),
    refetchInterval: 60_000, // only while the tab is visible (React Query default); the API caches 60 s
  });
  const first = me?.name?.split(' ')[0] ?? '';
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const today = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });

  if (isLoading || !d)
    return (
      <div className="grid gap-6">
        <Skeleton className="h-16 w-80 rounded-xl" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-36 rounded-2xl" />
          ))}
        </div>
        <Skeleton className="h-80 rounded-2xl" />
      </div>
    );

  const s = d.series;
  const live = d.agent.planActive && d.agent.isActive && d.channels.some((c) => c.status === 'CONNECTED');
  const hours = Math.round((d.impact.minutesSaved / 60) * 10) / 10;

  return (
    <div className="grid min-w-0 gap-8 [&>*]:min-w-0">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-muted-foreground">{today}</p>
          <h1 className="mt-1 font-display text-[28px] font-semibold tracking-tight sm:text-[30px]">
            {greet}
            {first ? `, ${first}` : ''}
          </h1>
        </div>
        <div
          className={cn(
            'inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-medium ring-1',
            live
              ? 'bg-primary-tint text-primary ring-primary/15'
              : 'bg-amber-50 text-amber-900 ring-amber-200',
          )}
        >
          <span className={cn('h-2 w-2 rounded-full', live ? 'animate-pulse bg-primary' : 'bg-amber-500')} />
          {d.agent.name} is{' '}
          {live
            ? 'live and answering'
            : !d.agent.planActive
              ? 'paused (plan inactive)'
              : !d.agent.isActive
                ? 'paused'
                : 'waiting for a channel'}
        </div>
      </div>

      <div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Kpi
            label="Conversations"
            value={formatNumber(sum(s, 'conversations', 23, 30))}
            icon={MessagesSquare}
            d={delta(s, 'conversations')}
          >
            <Spark data={s} k="conversations" />
          </Kpi>
          <Kpi
            label="AI replies"
            value={formatNumber(d.usage.messagesThisMonth)}
            icon={Bot}
            hint={
              d.usage.messageLimit
                ? `of ${formatNumber(d.usage.messageLimit)} this month`
                : 'This month · unlimited'
            }
          >
            <div className="flex justify-end">
              <Ring used={d.usage.messagesThisMonth} limit={d.usage.messageLimit} />
            </div>
          </Kpi>
          <Kpi
            label="New leads"
            value={formatNumber(sum(s, 'leads', 23, 30))}
            icon={UserPlus}
            d={delta(s, 'leads')}
          >
            <Spark data={s} k="leads" />
          </Kpi>
          <Kpi
            label="Flow runs"
            value={formatNumber(sum(s, 'flowRuns', 23, 30))}
            icon={Workflow}
            d={delta(s, 'flowRuns')}
          >
            <Spark data={s} k="flowRuns" />
          </Kpi>
        </div>
        {hours > 0 && (
          <p className="mt-3 text-sm text-muted-foreground">
            Your agent has saved you about{' '}
            <span className="font-semibold text-foreground">{hours} hours</span> of replying so far.
          </p>
        )}
      </div>

      <ActivityChart data={s} />

      <SetupChecklist d={d} />

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr] [&>*]:min-w-0">
        <section className="rounded-2xl border border-border/80 bg-surface">
          <div className="flex items-center justify-between px-6 pt-5">
            <h2 className="font-display text-base font-semibold">Recent conversations</h2>
            <Button asChild variant="ghost" size="sm">
              <Link href="/conversations">
                View all <ArrowRight />
              </Link>
            </Button>
          </div>
          {d.recentConversations.length ? (
            <ul className="mt-2 divide-y px-2 pb-2">
              {d.recentConversations.map((c) => (
                <li key={c.id}>
                  <Link
                    href={`/conversations?id=${c.id}`}
                    className="flex items-center gap-3 rounded-xl px-4 py-3 transition-colors hover:bg-surface-muted"
                  >
                    <div className="relative">
                      <Avatar name={c.contact.name ?? c.contact.externalId} />
                      <span className="absolute -bottom-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-white ring-1 ring-border">
                        <ChannelIcon type={c.channelType} className="h-2.5 w-2.5" />
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-sm font-semibold">
                          {c.contact.name ?? c.contact.externalId}
                        </span>
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {timeAgo(c.lastMessageAt)}
                        </span>
                      </div>
                      <p className="truncate text-sm text-muted-foreground">{c.lastMessage ?? '—'}</p>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <div className="p-6">
              <EmptyState
                icon={MessagesSquare}
                title="No conversations yet"
                description="Connect a channel and message your bot to see chats here."
                action={
                  <Button asChild size="sm">
                    <Link href="/integrations">Connect a channel</Link>
                  </Button>
                }
              />
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-border/80 bg-surface">
          <div className="flex items-center justify-between px-6 pt-5">
            <h2 className="font-display text-base font-semibold">Channels</h2>
            <Button asChild variant="ghost" size="sm">
              <Link href="/integrations">
                Manage <ArrowRight />
              </Link>
            </Button>
          </div>
          {d.channels.length ? (
            <ul className="mt-2 grid gap-1 px-2 pb-3">
              {d.channels.map((c) => {
                const ok = c.status === 'CONNECTED';
                return (
                  <li key={c.id} className="flex items-center gap-3 rounded-xl px-4 py-3">
                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-surface-muted">
                      <ChannelIcon type={c.type} className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold">{c.name}</div>
                      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <span
                          className={cn(
                            'h-1.5 w-1.5 rounded-full',
                            ok
                              ? 'bg-primary'
                              : c.status === 'ERROR' || c.status === 'DISCONNECTED'
                                ? 'bg-danger'
                                : 'bg-amber-500',
                          )}
                        />
                        {CHANNEL_LABEL[c.type]} · {ok ? 'Connected' : c.status.toLowerCase()}
                      </div>
                    </div>
                    {!ok && (
                      <Button asChild size="sm" variant="outline">
                        <Link href="/integrations">
                          <RefreshCw /> Reconnect
                        </Link>
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="px-6 py-6 text-sm text-muted-foreground">No channels yet.</p>
          )}
        </section>
      </div>
    </div>
  );
}
