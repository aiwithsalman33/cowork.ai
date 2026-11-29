'use client';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, Search, UserPlus } from 'lucide-react';
import { PageHeader, EmptyState } from '@/components/ui/misc';
import { SectionCard } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DataTable } from '@/components/ui/data';
import { get } from '@/lib/api';
import { timeAgo } from '@/lib/utils';

type Lead = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  interest: string | null;
  notes: string | null;
  createdAt: string;
};

export default function LeadsPage() {
  const [q, setQ] = useState('');
  const { data, isLoading } = useQuery({
    queryKey: ['leads'],
    queryFn: () => get<{ leads: Lead[] }>('/leads'),
  });
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    const all = data?.leads ?? [];
    return t
      ? all.filter((l) =>
          [l.name, l.phone, l.email, l.interest, l.notes].some((v) => v?.toLowerCase().includes(t)),
        )
      : all;
  }, [data, q]);

  return (
    <div>
      <PageHeader
        title="Leads"
        description="People your agent and flows collected details from."
        breadcrumbs={[{ label: 'Customers' }, { label: 'Leads' }]}
        actions={
          <Button asChild variant="outline">
            <a href="/api/leads.csv" download>
              <Download /> Export CSV
            </a>
          </Button>
        }
      />
      <SectionCard title="All leads" description="Newest first. Export includes every lead.">
        {!isLoading && !data?.leads.length ? (
          <EmptyState
            icon={UserPlus}
            title="No leads yet"
            description="Turn on the Lead Capture skill or a lead capture flow."
          />
        ) : (
          <>
            <div className="relative mb-3 max-w-sm">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search leads"
                className="pl-9"
                aria-label="Search leads"
              />
            </div>
            <DataTable
              rows={rows}
              loading={isLoading}
              rowKey={(l) => l.id}
              pageSize={20}
              columns={[
                {
                  key: 'name',
                  header: 'Name',
                  cell: (l) => <span className="font-medium">{l.name}</span>,
                  sortValue: (l) => l.name,
                },
                { key: 'phone', header: 'Phone', cell: (l) => l.phone ?? '—', className: 'tabular' },
                {
                  key: 'email',
                  header: 'Email',
                  cell: (l) => l.email ?? '—',
                  className: 'hidden md:table-cell',
                },
                {
                  key: 'interest',
                  header: 'Interest',
                  cell: (l) => l.interest ?? '—',
                  className: 'hidden lg:table-cell',
                },
                {
                  key: 'notes',
                  header: 'Notes',
                  cell: (l) => <span className="line-clamp-2">{l.notes ?? '—'}</span>,
                  className: 'hidden lg:table-cell',
                },
                {
                  key: 'created',
                  header: 'Added',
                  cell: (l) => timeAgo(l.createdAt),
                  sortValue: (l) => l.createdAt,
                  className: 'whitespace-nowrap',
                },
              ]}
            />
          </>
        )}
      </SectionCard>
    </div>
  );
}
