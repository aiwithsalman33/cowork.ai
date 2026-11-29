'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { History } from 'lucide-react';
import { SectionCard } from '@/components/ui/card';
import { StatusPill } from '@/components/ui/badge';
import { EmptyState, Skeleton } from '@/components/ui/misc';
import { Sheet } from '@/components/ui/data';
import { get } from '@/lib/api';
import { timeAgo } from '@/lib/utils';

type Run = {
  id: string;
  status: string;
  flowVersion: number;
  conversationId: string;
  contact: string;
  currentNodeKey: string | null;
  startedAt: string;
  endedAt: string | null;
  endReason: string | null;
};
type RunsRes = { runs: Run[]; nodeStats: Record<string, number> };
type Timeline = { events: { type: string; nodeKey: string | null; detail: string; at: string }[] };

const VARIANT: Record<string, 'success' | 'info' | 'warning' | 'danger' | 'secondary'> = {
  ACTIVE: 'info',
  COMPLETED: 'success',
  AI_HANDOFF: 'success',
  HANDED_OFF: 'warning',
  PAUSED_BY_OWNER: 'warning',
  TIMED_OUT: 'secondary',
  CANCELLED: 'secondary',
  FAILED: 'danger',
};
const label = (s: string) => s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, ' ');

export function RunsView({ flowId }: { flowId: string }) {
  const [open, setOpen] = useState<Run | null>(null);
  const { data, isLoading } = useQuery({
    queryKey: ['flow-runs', flowId],
    queryFn: () => get<RunsRes>(`/flows/${flowId}/runs`),
    refetchInterval: 10_000,
  });
  const timeline = useQuery({
    queryKey: ['flow-run', open?.id],
    queryFn: () => get<Timeline>(`/flows/runs/${open!.id}`),
    enabled: !!open,
  });
  const top = Object.entries(data?.nodeStats ?? {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8);

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_280px]">
      <SectionCard title="Recent runs" description="The last 50 chats that went through this flow.">
        {isLoading ? (
          <Skeleton className="h-24" />
        ) : !data?.runs.length ? (
          <EmptyState
            icon={History}
            title="No runs yet"
            description="Publish the flow and turn it on, then message your bot."
          />
        ) : (
          <div className="divide-y rounded-lg border">
            {data.runs.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setOpen(r)}
                className="flex w-full flex-wrap items-center gap-3 px-4 py-2.5 text-left hover:bg-surface-muted"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{r.contact}</div>
                  <div className="text-xs text-muted-foreground">
                    v{r.flowVersion} · started {timeAgo(r.startedAt)}
                    {r.endReason
                      ? ` · ${r.endReason.replace(/_/g, ' ')}`
                      : r.currentNodeKey
                        ? ` · at ${r.currentNodeKey}`
                        : ''}
                  </div>
                </div>
                <StatusPill variant={VARIANT[r.status] ?? 'secondary'}>{label(r.status)}</StatusPill>
              </button>
            ))}
          </div>
        )}
      </SectionCard>
      <SectionCard title="Busiest steps" description="Visits in the last 30 days.">
        {top.length ? (
          <ul className="grid gap-2 text-sm">
            {top.map(([k, n]) => (
              <li key={k} className="flex justify-between">
                <span className="font-mono text-xs">{k}</span>
                <span className="tabular">{n}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No data yet.</p>
        )}
      </SectionCard>
      <Sheet
        open={!!open}
        onOpenChange={(o) => !o && setOpen(null)}
        title={open ? `Run · ${open.contact}` : ''}
        description={open ? label(open.status) : undefined}
      >
        {open && (
          <div className="grid gap-4">
            <Link
              href={`/conversations?c=${open.conversationId}`}
              className="text-sm font-medium text-primary hover:underline"
            >
              Open the conversation →
            </Link>
            <ol className="relative grid gap-3 border-l pl-4">
              {timeline.data?.events.map((e, i) => (
                <li key={i} className="text-sm">
                  <span className="absolute -left-[5px] mt-1.5 h-2.5 w-2.5 rounded-full bg-primary" />
                  <div className="font-medium">
                    {e.type === 'node' ? `Step ${e.nodeKey}` : label(e.type)}
                    {e.type !== 'node' && e.nodeKey ? ` (${e.nodeKey})` : ''}
                  </div>
                  {e.detail && <div className="text-xs text-muted-foreground">{e.detail}</div>}
                  <div className="text-[11px] text-muted-foreground">
                    {new Date(e.at).toLocaleString('en-IN')}
                  </div>
                </li>
              ))}
            </ol>
          </div>
        )}
      </Sheet>
    </div>
  );
}
