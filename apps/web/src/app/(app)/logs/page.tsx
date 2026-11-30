'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, ScrollText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { StatusPill } from '@/components/ui/badge';
import { EmptyState, PageHeader, Skeleton } from '@/components/ui/misc';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { get } from '@/lib/api';
import { cn, formatDateTime } from '@/lib/utils';

type Level = 'INFO' | 'WARN' | 'ERROR';
type Log = {
  id: string;
  level: Level;
  type: string;
  message: string;
  createdAt: string;
  meta?: Record<string, unknown> | null;
};
const LEVEL: Record<Level, { label: string; variant: 'info' | 'warning' | 'danger' }> = {
  INFO: { label: 'Info', variant: 'info' },
  WARN: { label: 'Warning', variant: 'warning' },
  ERROR: { label: 'Error', variant: 'danger' },
};
const TYPES: [string, string][] = [
  ['', 'All types'],
  ['reply.', 'Replies'],
  ['flow.', 'Flows'],
  ['tool.', 'Agent tools'],
  ['knowledge.', 'Knowledge'],
  ['products.', 'Products'],
  ['channel', 'Channels'],
  ['account', 'Account'],
];

function Row({ l }: { l: Log }) {
  const [open, setOpen] = useState(false);
  return (
    <li>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="grid w-full grid-cols-[90px_1fr_auto] items-start gap-4 px-5 py-3.5 text-left hover:bg-surface-muted sm:grid-cols-[100px_1fr_170px_20px]"
      >
        <StatusPill variant={LEVEL[l.level].variant}>{LEVEL[l.level].label}</StatusPill>
        <span className="min-w-0">
          <span className={cn('block text-sm', !open && 'truncate')}>{l.message}</span>
          <span className="mt-0.5 block font-mono text-[11px] text-muted-foreground">{l.type}</span>
        </span>
        <span className="hidden text-right text-xs text-muted-foreground sm:block">
          {formatDateTime(l.createdAt)}
        </span>
        <ChevronDown
          className={cn('h-4 w-4 text-muted-foreground transition-transform', open && 'rotate-180')}
        />
      </button>
      {open && (
        <div className="mx-5 mb-4 grid gap-2 rounded-xl bg-surface-muted p-4 text-xs">
          <div>
            <span className="text-muted-foreground">When: </span>
            {new Date(l.createdAt).toLocaleString('en-IN')}
          </div>
          {l.meta && Object.keys(l.meta).length > 0 && (
            <pre className="overflow-x-auto whitespace-pre-wrap font-mono text-[11px]">
              {JSON.stringify(l.meta, null, 2)}
            </pre>
          )}
        </div>
      )}
    </li>
  );
}

export default function LogsPage() {
  const [level, setLevel] = useState<'ALL' | Level>('ALL');
  const [type, setType] = useState('');
  const [days, setDays] = useState('30');
  const [page, setPage] = useState(1);
  const qs = `level=${level}&page=${page}${type ? `&type=${encodeURIComponent(type)}` : ''}${days !== 'all' ? `&days=${days}` : ''}`;
  const { data, isLoading } = useQuery({
    queryKey: ['logs', qs],
    queryFn: () => get<{ items: Log[]; total: number; pageSize: number }>(`/logs?${qs}`),
    refetchInterval: 15_000,
  });
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const reset = () => setPage(1);

  return (
    <div>
      <PageHeader
        title="Logs"
        description="What your agent did: replies, flows, tools, connections and errors."
      />
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-full border bg-white p-1" role="tablist" aria-label="Level">
          {(['ALL', 'INFO', 'WARN', 'ERROR'] as const).map((l) => (
            <button
              key={l}
              type="button"
              role="tab"
              aria-selected={level === l}
              onClick={() => {
                setLevel(l);
                reset();
              }}
              className={cn(
                'rounded-full px-3.5 py-1 text-sm font-medium',
                level === l ? 'bg-primary text-white' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {l === 'ALL' ? 'All' : LEVEL[l].label + 's'}
            </button>
          ))}
        </div>
        <Select
          value={type || 'all'}
          onValueChange={(v) => {
            setType(v === 'all' ? '' : v);
            reset();
          }}
        >
          <SelectTrigger className="h-9 w-44 rounded-full bg-white" aria-label="Type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {TYPES.map(([v, l]) => (
              <SelectItem key={v || 'all'} value={v || 'all'}>
                {l}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={days}
          onValueChange={(v) => {
            setDays(v);
            reset();
          }}
        >
          <SelectTrigger className="h-9 w-40 rounded-full bg-white" aria-label="Date range">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="1">Last 24 hours</SelectItem>
            <SelectItem value="7">Last 7 days</SelectItem>
            <SelectItem value="30">Last 30 days</SelectItem>
            <SelectItem value="90">Last 90 days</SelectItem>
          </SelectContent>
        </Select>
        {data && (
          <span className="ml-auto text-sm text-muted-foreground">
            {data.total.toLocaleString('en-IN')} events
          </span>
        )}
      </div>
      {isLoading ? (
        <Skeleton className="h-80 rounded-2xl" />
      ) : !data?.items.length ? (
        <EmptyState icon={ScrollText} title="Nothing here" description="No events match these filters." />
      ) : (
        <ul className="divide-y overflow-hidden rounded-2xl border bg-white">
          {data.items.map((l) => (
            <Row key={l.id} l={l} />
          ))}
        </ul>
      )}
      {pages > 1 && (
        <div className="mt-5 flex items-center justify-center gap-3 text-sm">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Newer
          </Button>
          {page} / {pages}
          <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>
            Older
          </Button>
        </div>
      )}
    </div>
  );
}
