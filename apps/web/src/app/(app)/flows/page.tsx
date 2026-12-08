/**
 * Flows list. Adapted from wacrm (MIT, © 2026 Arnas Donauskas): src/app/(dashboard)/flows/page.tsx
 * (list of flows with status and activation, template gallery for "New flow"). Changes: card
 * gallery with channel icons, trigger summary, a prominent On/Off switch, 30-day run counts,
 * plan usage with an upgrade prompt at the limit.
 */
'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, MoreHorizontal, Pencil, Plus, Sparkles, Trash2, Workflow, Zap } from 'lucide-react';
import { toast } from 'sonner';
import type { FlowDTO } from '@cowork/shared/flows';
import type { ChannelDTO } from '@cowork/shared/types';
import { PageHeader, EmptyState, Skeleton } from '@/components/ui/misc';
import { StatusPill } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Button, IconButton } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ChannelIcon } from '@/components/channel-badge';
import { ApiError, del, get, patch, post } from '@/lib/api';
import { cn, timeAgo } from '@/lib/utils';

type ListRes = { flows: FlowDTO[]; usage: { used: number; limit: number | null } };
type Tpl = { id: string; name: string; description: string; triggerType: string };

function triggerSummary(f: FlowDTO) {
  switch (f.triggerType) {
    case 'KEYWORD': {
      const kws = f.triggerConfig.keywords ?? [];
      return kws.length
        ? `When someone sends ${kws
            .slice(0, 3)
            .map((k) => `“${k}”`)
            .join(', ')}${kws.length > 3 ? ` +${kws.length - 3}` : ''}`
        : 'Keyword (none set)';
    }
    case 'FIRST_MESSAGE':
      return 'A new customer’s first message';
    case 'ANY_MESSAGE':
      return 'Any message';
    default:
      return 'Started by you from the inbox';
  }
}

function FlowCard({
  f,
  channels,
  full,
  onChanged,
}: {
  f: FlowDTO;
  channels: ChannelDTO[];
  full: boolean;
  onChanged: () => void;
}) {
  const picked = f.channelIds.length ? channels.filter((c) => f.channelIds.includes(c.id)) : channels;
  async function act(fn: () => Promise<unknown>, ok?: string) {
    try {
      await fn();
      if (ok) toast.success(ok);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Something went wrong');
    }
    onChanged();
  }
  return (
    <article
      className={cn(
        'flex flex-col rounded-2xl border bg-surface p-5 shadow-[0_1px_2px_rgba(15,31,22,0.04)] transition-shadow hover:shadow-md',
        f.enabled && 'ring-1 ring-primary/30',
      )}
    >
      <div className="flex items-start gap-3">
        <span
          className={cn(
            'flex h-10 w-10 shrink-0 items-center justify-center rounded-full',
            f.enabled ? 'bg-primary text-white' : 'bg-primary-tint text-primary',
          )}
        >
          <Workflow className="h-[18px] w-[18px]" strokeWidth={1.75} />
        </span>
        <div className="min-w-0 flex-1">
          <Link href={`/flows/${f.id}`} className="block truncate text-base font-semibold hover:text-primary">
            {f.name}
          </Link>
          <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
            {picked.length ? (
              picked.slice(0, 4).map((c) => <ChannelIcon key={c.id} type={c.type} className="h-3.5 w-3.5" />)
            ) : (
              <span>No channels yet</span>
            )}
            <span>
              ·{' '}
              {f.channelIds.length
                ? `${picked.length} channel${picked.length === 1 ? '' : 's'}`
                : 'All channels'}
            </span>
          </div>
        </div>
        <Switch
          checked={f.enabled}
          disabled={f.status === 'DRAFT'}
          onCheckedChange={(v) =>
            act(() => patch(`/flows/${f.id}`, { enabled: v }), v ? 'Flow is on' : 'Flow is off')
          }
          aria-label={`Turn ${f.name} on or off`}
        />
      </div>

      <p className="mt-4 flex items-center gap-2 text-sm text-foreground/80">
        <Zap className="h-4 w-4 shrink-0 text-amber-500" strokeWidth={1.75} /> {triggerSummary(f)}
      </p>

      <dl className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-surface-muted/70 p-3 text-center">
        {[
          ['Started', f.stats.runs30d],
          ['Completed', f.stats.completed30d],
          ['Handed off', f.stats.handedOff30d],
        ].map(([l, v]) => (
          <div key={l as string}>
            <dt className="text-[11px] text-muted-foreground">{l}</dt>
            <dd className="tabular text-lg font-semibold">{v}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-4 flex items-center gap-2">
        {f.status === 'DRAFT' ? (
          <StatusPill variant="secondary">Draft</StatusPill>
        ) : f.hasUnpublishedChanges ? (
          <StatusPill variant="warning">Live v{f.publishedVersion} · edits pending</StatusPill>
        ) : (
          <StatusPill variant="success">Live v{f.publishedVersion}</StatusPill>
        )}
        <span className="truncate text-xs text-muted-foreground">
          {f.stats.lastRunAt ? `Last run ${timeAgo(f.stats.lastRunAt)}` : 'No runs yet'} · 30 days
        </span>
        <div className="ml-auto flex items-center gap-1">
          <Button asChild size="sm" variant="ghost">
            <Link href={`/flows/${f.id}`}>
              <Pencil /> Edit
            </Link>
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <IconButton label={`More actions for ${f.name}`} size="sm">
                <MoreHorizontal />
              </IconButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                disabled={full}
                onSelect={() => act(() => post(`/flows/${f.id}/duplicate`), 'Duplicated')}
              >
                <Copy /> Duplicate
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() =>
                  confirm(`Delete "${f.name}"? Chats running it will stop.`) &&
                  act(() => del(`/flows/${f.id}`), 'Deleted')
                }
              >
                <Trash2 /> Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </article>
  );
}

export default function FlowsPage() {
  const qc = useQueryClient();
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [template, setTemplate] = useState<string | null>(null);
  const { data, isLoading } = useQuery({ queryKey: ['flows'], queryFn: () => get<ListRes>('/flows') });
  const tpls = useQuery({
    queryKey: ['flow-templates'],
    queryFn: () => get<{ templates: Tpl[] }>('/flows/templates'),
  });
  const channels = useQuery({
    queryKey: ['channels'],
    queryFn: () => get<{ channels: ChannelDTO[] }>('/channels'),
  });
  const reload = () => qc.invalidateQueries({ queryKey: ['flows'] });
  const limit = data?.usage.limit ?? null;
  const full = !!data && limit !== null && data.usage.used >= limit;

  async function create() {
    try {
      const res = await post<{ flow: FlowDTO }>('/flows', {
        name: name.trim() || 'New flow',
        ...(template ? { template } : {}),
      });
      router.push(`/flows/${res.flow.id}`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not create the flow');
    }
  }

  return (
    <div>
      <PageHeader
        title="Flows"
        description="Guided chats with buttons, lists and questions on WhatsApp and Telegram. Flows run before your AI agent."
        actions={
          <div className="flex items-center gap-3">
            {data && (
              <span className="tabular text-sm text-muted-foreground">
                {data.usage.used} / {limit === null ? '∞' : limit} flows
              </span>
            )}
            <Button onClick={() => setCreating(true)} disabled={full}>
              <Plus /> New flow
            </Button>
          </div>
        }
      />

      {full && (
        <div className="mb-6 flex flex-wrap items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm">
          <Sparkles className="h-5 w-5 text-amber-600" />
          <span className="flex-1">
            You’re using all {limit} flow{limit === 1 ? '' : 's'} on your plan. Upgrade to create more, or
            delete one you don’t need.
          </span>
          <Button asChild size="sm">
            <Link href="/billing">See plans</Link>
          </Button>
        </div>
      )}

      {isLoading ? (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-64 rounded-2xl" />
          ))}
        </div>
      ) : !data?.flows.length ? (
        <EmptyState
          icon={Workflow}
          title="Create your first flow"
          description="Start from a template like a welcome menu or lead capture. Test it in the phone preview before it goes live."
          action={
            <Button onClick={() => setCreating(true)}>
              <Plus /> New flow
            </Button>
          }
        />
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {data.flows.map((f) => (
            <FlowCard
              key={f.id}
              f={f}
              channels={channels.data?.channels ?? []}
              full={full}
              onChanged={reload}
            />
          ))}
        </div>
      )}

      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>New flow</DialogTitle>
            <DialogDescription>
              Start blank or from a template. You can change everything later.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Flow name"
              maxLength={80}
              aria-label="Flow name"
            />
            <div className="grid gap-2 sm:grid-cols-2">
              {[
                { id: '', name: 'Blank', description: 'Start from an empty canvas.', triggerType: '' },
                ...(tpls.data?.templates ?? []),
              ].map((t) => (
                <button
                  key={t.id || 'blank'}
                  type="button"
                  onClick={() => {
                    setTemplate(t.id || null);
                    if (!name.trim() && t.id) setName(t.name);
                  }}
                  className={cn(
                    'rounded-2xl border p-4 text-left text-sm transition-colors hover:border-primary',
                    (template ?? '') === t.id && 'border-primary bg-primary-tint',
                  )}
                  aria-pressed={(template ?? '') === t.id}
                >
                  <div className="font-semibold">{t.name}</div>
                  <div className="mt-0.5 text-xs text-muted-foreground">{t.description}</div>
                </button>
              ))}
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setCreating(false)}>
              Cancel
            </Button>
            <Button onClick={create}>Create flow</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
