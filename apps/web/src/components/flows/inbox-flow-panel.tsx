'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Pause, Play, Square, Workflow } from 'lucide-react';
import { toast } from 'sonner';
import type { FlowDTO } from '@cowork/shared/flows';
import { Button } from '@/components/ui/button';
import { StatusPill } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ApiError, get, post } from '@/lib/api';

type Panel = {
  run: {
    id: string;
    status: string;
    currentNodeKey: string | null;
    startedAt: string;
    vars?: Record<string, string>;
    flow: { id: string; name: string } | null;
  } | null;
  aiPausedUntil: string | null;
};

/** Inbox side panel: the running flow, stop / resume, and start a flow by hand. */
export function InboxFlowPanel({ conversationId }: { conversationId: string }) {
  const qc = useQueryClient();
  const [pick, setPick] = useState('');
  const key = ['conversation-flow', conversationId];
  const { data } = useQuery({
    queryKey: key,
    queryFn: () => get<Panel>(`/conversations/${conversationId}/flow`),
    refetchInterval: 5000,
  });
  const flows = useQuery({ queryKey: ['flows'], queryFn: () => get<{ flows: FlowDTO[] }>('/flows') });
  const published = (flows.data?.flows ?? []).filter((f) => f.status === 'PUBLISHED');

  async function act(path: string, body?: unknown, ok?: string) {
    try {
      await post(`/conversations/${conversationId}/flow/${path}`, body);
      if (ok) toast.success(ok);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Something went wrong');
    }
    qc.invalidateQueries({ queryKey: key });
    qc.invalidateQueries({ queryKey: ['thread', conversationId] });
  }

  const paused = data?.aiPausedUntil && new Date(data.aiPausedUntil) > new Date();
  return (
    <div className="space-y-3 rounded-lg border p-3">
      <div className="flex items-center gap-2 text-sm font-semibold">
        <Workflow className="h-4 w-4 text-primary" /> Flow
      </div>
      {data?.run ? (
        <div className="space-y-2 text-sm">
          <div className="flex items-center justify-between gap-2">
            {data.run.flow ? (
              <Link href={`/flows/${data.run.flow.id}`} className="truncate font-medium hover:text-primary">
                {data.run.flow.name}
              </Link>
            ) : (
              <span>Flow</span>
            )}
            <StatusPill variant={data.run.status === 'ACTIVE' ? 'info' : 'warning'}>
              {data.run.status === 'ACTIVE' ? 'Running' : 'Paused'}
            </StatusPill>
          </div>
          {data.run.currentNodeKey && (
            <div className="text-xs text-muted-foreground">At step {data.run.currentNodeKey}</div>
          )}
          {data.run.vars && Object.keys(data.run.vars).length > 0 && (
            <dl className="grid gap-1 rounded-lg bg-surface-muted p-2 text-xs">
              {Object.entries(data.run.vars).map(([k, v]) => (
                <div key={k} className="flex gap-2">
                  <dt className="w-24 shrink-0 truncate font-mono text-muted-foreground">{k}</dt>
                  <dd className="min-w-0 truncate">{v}</dd>
                </div>
              ))}
            </dl>
          )}
          <div className="flex gap-2">
            {data.run.status === 'PAUSED_BY_OWNER' && (
              <Button size="sm" variant="outline" onClick={() => act('resume', undefined, 'Flow resumed')}>
                <Play /> Resume
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={() => act('stop', undefined, 'Flow stopped')}>
              <Square /> Stop
            </Button>
          </div>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">No flow is running in this chat.</p>
      )}
      {paused && (
        <div className="space-y-2 rounded-md bg-amber-50 p-2 text-xs text-amber-900">
          <div className="flex items-center gap-1 font-medium">
            <Pause className="h-3 w-3" /> AI paused (handed to your team)
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => act('resume', undefined, 'AI replies are back on')}
          >
            Turn AI back on
          </Button>
        </div>
      )}
      {published.length > 0 && (
        <div className="flex gap-2">
          <Select value={pick} onValueChange={setPick}>
            <SelectTrigger aria-label="Choose a flow to start" className="h-8">
              <SelectValue placeholder="Start a flow…" />
            </SelectTrigger>
            <SelectContent>
              {published.map((f) => (
                <SelectItem key={f.id} value={f.id}>
                  {f.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button size="sm" disabled={!pick} onClick={() => act('start', { flowId: pick }, 'Flow started')}>
            Start
          </Button>
        </div>
      )}
    </div>
  );
}
