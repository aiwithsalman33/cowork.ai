'use client';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Download, Mail, Phone, Search, UserPlus } from 'lucide-react';
import type { ChannelType } from '@cowork/shared/types';
import { PageHeader, EmptyState, Avatar, Skeleton } from '@/components/ui/misc';
import { Button } from '@/components/ui/button';
import { DataTable, Sheet } from '@/components/ui/data';
import { ChannelIcon, CHANNEL_LABEL } from '@/components/channel-badge';
import { get } from '@/lib/api';
import { cn, timeAgo } from '@/lib/utils';

type Lead = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  interest: string | null;
  notes: string | null;
  createdAt: string;
  contactId: string | null;
  tags: string[];
  source: ChannelType | null;
};

function Tags({ tags, max = 3 }: { tags: string[]; max?: number }) {
  if (!tags.length) return <span className="text-muted-foreground">—</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {tags.slice(0, max).map((t) => (
        <span
          key={t}
          className="rounded-full bg-primary-tint px-2 py-0.5 text-[11px] font-medium text-primary"
        >
          {t}
        </span>
      ))}
      {tags.length > max && <span className="text-[11px] text-muted-foreground">+{tags.length - max}</span>}
    </span>
  );
}

export default function LeadsPage() {
  const [q, setQ] = useState('');
  const [tag, setTag] = useState<string | null>(null);
  const [open, setOpen] = useState<Lead | null>(null);
  const { data, isLoading } = useQuery({
    queryKey: ['leads'],
    queryFn: () => get<{ leads: Lead[] }>('/leads'),
  });
  const all = useMemo(() => data?.leads ?? [], [data]);
  const allTags = useMemo(() => [...new Set(all.flatMap((l) => l.tags))].sort(), [all]);
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    return all.filter(
      (l) =>
        (!tag || l.tags.includes(tag)) &&
        (!t ||
          [l.name, l.phone, l.email, l.interest, l.notes, ...l.tags].some((v) =>
            v?.toLowerCase().includes(t),
          )),
    );
  }, [all, q, tag]);
  const week = all.filter((l) => Date.now() - new Date(l.createdAt).getTime() < 7 * 86_400_000).length;

  return (
    <div>
      <PageHeader
        title="Leads"
        description="Customers who shared their details with your agent or a flow."
        actions={
          <Button asChild variant="outline">
            <a href="/api/leads.csv" download>
              <Download /> Export CSV
            </a>
          </Button>
        }
      />
      {isLoading ? (
        <Skeleton className="h-96 rounded-2xl" />
      ) : !all.length ? (
        <EmptyState
          icon={UserPlus}
          title="No leads yet"
          description="Turn on the Lead Capture skill or a lead capture flow, and new leads show up here."
          action={
            <Button asChild>
              <Link href="/flows">Create a lead capture flow</Link>
            </Button>
          }
        />
      ) : (
        <div className="grid gap-6">
          <div className="flex flex-wrap items-center gap-x-8 gap-y-2 text-sm">
            <span>
              <span className="tabular font-display text-2xl font-semibold">{all.length}</span>{' '}
              <span className="text-muted-foreground">leads</span>
            </span>
            <span>
              <span className="tabular font-display text-2xl font-semibold text-primary">{week}</span>{' '}
              <span className="text-muted-foreground">this week</span>
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-full max-w-sm">
              <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search name, phone, email, tag"
                aria-label="Search leads"
                className="h-10 w-full rounded-full border bg-white pl-10 pr-4 text-sm outline-none focus:ring-2 focus:ring-ring"
              />
            </div>
            {allTags.length > 0 && (
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by tag">
                <button
                  type="button"
                  onClick={() => setTag(null)}
                  className={cn(
                    'rounded-full px-3 py-1 text-xs font-medium',
                    !tag
                      ? 'bg-primary text-white'
                      : 'bg-surface-muted text-muted-foreground hover:text-foreground',
                  )}
                >
                  All
                </button>
                {allTags.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTag(tag === t ? null : t)}
                    className={cn(
                      'rounded-full px-3 py-1 text-xs font-medium',
                      tag === t
                        ? 'bg-primary text-white'
                        : 'bg-surface-muted text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {t}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="overflow-hidden rounded-2xl border bg-white">
            <DataTable
              rows={rows}
              rowKey={(l) => l.id}
              pageSize={20}
              onRowClick={setOpen}
              columns={[
                {
                  key: 'name',
                  header: 'Lead',
                  cell: (l) => (
                    <span className="flex items-center gap-3">
                      <Avatar name={l.name} className="h-8 w-8 text-xs" />
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{l.name}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {l.phone ?? l.email ?? '—'}
                        </span>
                      </span>
                    </span>
                  ),
                  sortValue: (l) => l.name,
                },
                {
                  key: 'tags',
                  header: 'Tags',
                  cell: (l) => <Tags tags={l.tags} />,
                  className: 'hidden md:table-cell',
                },
                {
                  key: 'interest',
                  header: 'Interest',
                  cell: (l) => l.interest ?? '—',
                  className: 'hidden lg:table-cell',
                },
                {
                  key: 'source',
                  header: 'Source',
                  cell: (l) =>
                    l.source ? (
                      <span className="inline-flex items-center gap-1.5 text-sm">
                        <ChannelIcon type={l.source} className="h-3.5 w-3.5" /> {CHANNEL_LABEL[l.source]}
                      </span>
                    ) : (
                      '—'
                    ),
                  className: 'hidden sm:table-cell',
                },
                {
                  key: 'created',
                  header: 'Added',
                  cell: (l) => (
                    <span className="whitespace-nowrap text-muted-foreground">{timeAgo(l.createdAt)}</span>
                  ),
                  sortValue: (l) => l.createdAt,
                },
              ]}
            />
          </div>
        </div>
      )}
      <Sheet
        open={!!open}
        onOpenChange={(o) => !o && setOpen(null)}
        title={open?.name ?? ''}
        description={open ? `Added ${timeAgo(open.createdAt)}` : undefined}
      >
        {open && (
          <div className="grid gap-6">
            <div className="grid gap-2">
              {open.phone && (
                <a
                  href={`tel:+${open.phone.replace(/\D/g, '')}`}
                  className="flex items-center gap-3 rounded-xl bg-surface-muted px-4 py-3 text-sm hover:bg-primary-tint"
                >
                  <Phone className="h-4 w-4 text-primary" /> +{open.phone.replace(/\D/g, '')}
                </a>
              )}
              {open.email && (
                <a
                  href={`mailto:${open.email}`}
                  className="flex items-center gap-3 rounded-xl bg-surface-muted px-4 py-3 text-sm hover:bg-primary-tint"
                >
                  <Mail className="h-4 w-4 text-primary" /> {open.email}
                </a>
              )}
            </div>
            <dl className="grid gap-3 text-sm">
              {[
                ['Interest', open.interest],
                ['Source', open.source ? CHANNEL_LABEL[open.source] : null],
                ['Notes', open.notes],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="text-xs font-semibold text-muted-foreground">{k}</dt>
                  <dd className="mt-0.5 whitespace-pre-wrap">{v || '—'}</dd>
                </div>
              ))}
              <div>
                <dt className="mb-1 text-xs font-semibold text-muted-foreground">Tags</dt>
                <dd>
                  <Tags tags={open.tags} max={20} />
                </dd>
              </div>
            </dl>
          </div>
        )}
      </Sheet>
    </div>
  );
}
