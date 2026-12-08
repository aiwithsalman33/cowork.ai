'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Brain, Eraser, MessageCircle, Search } from 'lucide-react';
import type { ChannelType } from '@cowork/shared/types';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Avatar, EmptyState, PageHeader, Skeleton } from '@/components/ui/misc';
import { ChannelIcon } from '@/components/channel-badge';
import { del, get } from '@/lib/api';
import { useAction } from '@/lib/hooks';
import { timeAgo } from '@/lib/utils';

type Item = {
  id: string;
  name: string | null;
  phone: string | null;
  channelType: ChannelType;
  profile: Record<string, string>;
  summary: string;
  messageCount: number;
  lastSeenAt: string;
  conversation: { id: string; summary: string } | null;
};

export default function LearningPage() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => {
    const t = setTimeout(() => {
      setQ(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);
  const { data, isLoading } = useQuery({
    queryKey: ['learning', page, q],
    queryFn: () =>
      get<{ items: Item[]; total: number; totalContacts: number; pageSize: number }>(
        `/learning?page=${page}&pageSize=24${q ? `&search=${encodeURIComponent(q)}` : ''}`,
      ),
  });
  const forget = useAction((id: string) => del(`/learning/${id}`), {
    success: 'Memory cleared',
    invalidate: [['learning']],
  });
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div>
      <PageHeader
        title="Learning"
        description="What your agent has learned about customers from past conversations. It uses this to personalise replies."
      />
      <div className="mb-6 flex flex-wrap items-center gap-x-8 gap-y-3">
        {data && (
          <>
            <span className="text-sm">
              <span className="tabular font-display text-2xl font-semibold text-primary">{data.total}</span>{' '}
              <span className="text-muted-foreground">customers remembered</span>
            </span>
            <span className="text-sm">
              <span className="tabular font-display text-2xl font-semibold">{data.totalContacts}</span>{' '}
              <span className="text-muted-foreground">customers in total</span>
            </span>
          </>
        )}
        <div className="relative ml-auto w-full max-w-xs">
          <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customers or facts"
            aria-label="Search customers"
            className="h-10 w-full rounded-full border bg-white pl-10 pr-4 text-sm outline-none focus:ring-2 focus:ring-ring"
          />
        </div>
      </div>
      {isLoading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-48 rounded-xl" />
          ))}
        </div>
      ) : !data?.items.length ? (
        <EmptyState
          icon={Brain}
          title="Nothing learned yet"
          description="After a few messages with a customer, the agent saves what it learns here — names, preferences, interests and more."
        />
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {data.items.map((c) => {
              const facts = Object.entries(c.profile ?? {}).filter(([k]) => k !== 'name');
              return (
                <Card key={c.id} className="flex flex-col">
                  <CardHeader className="flex-row items-center gap-3">
                    <Avatar name={c.name ?? c.phone} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold">
                        {c.name ?? (c.phone ? `+${c.phone}` : 'Unknown')}
                      </div>
                      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <ChannelIcon type={c.channelType} className="h-3 w-3" /> {c.messageCount} messages ·{' '}
                        {timeAgo(c.lastSeenAt)}
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="flex flex-1 flex-col gap-3">
                    {c.summary && <p className="text-sm">{c.summary}</p>}
                    {facts.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {facts.map(([k, v]) => (
                          <span key={k} className="rounded-full bg-primary-tint px-2.5 py-1 text-xs">
                            <span className="capitalize text-muted-foreground">{k.replace(/_/g, ' ')}:</span>{' '}
                            {String(v)}
                          </span>
                        ))}
                      </div>
                    )}
                    {c.conversation?.summary && (
                      <p className="border-l-2 border-primary/40 pl-3 text-xs text-muted-foreground">
                        {c.conversation.summary}
                      </p>
                    )}
                    <div className="mt-auto flex gap-2 pt-2">
                      {c.conversation && (
                        <Button variant="outline" size="sm" asChild>
                          <Link href={`/conversations?id=${c.conversation.id}`}>
                            <MessageCircle /> Open chat
                          </Link>
                        </Button>
                      )}
                      <Button variant="ghost" size="sm" onClick={() => forget.mutate(c.id)}>
                        <Eraser /> Forget
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
          {pages > 1 && (
            <div className="mt-6 flex items-center justify-center gap-3 text-sm">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                Previous
              </Button>
              Page {page} of {pages}
              <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>
                Next
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
