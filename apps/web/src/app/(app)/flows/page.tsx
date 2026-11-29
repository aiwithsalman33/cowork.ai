'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, MoreHorizontal, Plus, Trash2, Workflow } from 'lucide-react';
import { toast } from 'sonner';
import type { FlowDTO } from '@cowork/shared';
import { PageHeader, EmptyState, Skeleton } from '@/components/ui/misc';
import { SectionCard } from '@/components/ui/card';
import { StatusPill } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Button, IconButton } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { UsageMeter } from '@/components/ui/data';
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
import { ApiError, del, get, patch, post } from '@/lib/api';
import { timeAgo } from '@/lib/utils';

type ListRes = { flows: FlowDTO[]; usage: { used: number; limit: number | null } };
type Tpl = { id: string; name: string; description: string; triggerType: string };

const TRIGGER: Record<string, string> = {
  KEYWORD: 'Keyword',
  FIRST_MESSAGE: 'First message',
  ANY_MESSAGE: 'Any message',
  MANUAL: 'Manual',
};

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
  const reload = () => qc.invalidateQueries({ queryKey: ['flows'] });
  const full = !!data && data.usage.limit !== null && data.usage.used >= data.usage.limit;

  async function act(fn: () => Promise<unknown>, ok?: string) {
    try {
      await fn();
      if (ok) toast.success(ok);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Something went wrong');
    }
    reload();
  }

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
        description="Guided chats with buttons, lists and questions. They run before the AI."
        breadcrumbs={[{ label: 'Automation' }, { label: 'Flows' }]}
        actions={
          <Button onClick={() => setCreating(true)} disabled={full}>
            <Plus /> New flow
          </Button>
        }
      />
      <div className="grid gap-5 lg:grid-cols-[1fr_300px]">
        <SectionCard
          title="Your flows"
          description="Turn a flow on to use it. Lower priority numbers are checked first."
        >
          {isLoading ? (
            <Skeleton className="h-24" />
          ) : !data?.flows.length ? (
            <EmptyState
              icon={Workflow}
              title="No flows yet"
              description="Start from a template like a welcome menu or lead capture."
              action={
                <Button size="sm" onClick={() => setCreating(true)}>
                  <Plus /> Create your first flow
                </Button>
              }
            />
          ) : (
            <div className="divide-y rounded-lg border">
              {data.flows.map((f) => (
                <div key={f.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <Link
                    href={`/flows/${f.id}`}
                    className="min-w-0 flex-1 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <div className="truncate text-sm font-semibold hover:text-primary">{f.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {TRIGGER[f.triggerType]}
                      {f.triggerType === 'KEYWORD' && f.triggerConfig.keywords.length
                        ? `: ${f.triggerConfig.keywords.join(', ')}`
                        : ''}{' '}
                      · {f.stats.runs30d} runs (30 days), {f.stats.completed30d} completed · edited{' '}
                      {timeAgo(f.updatedAt)}
                    </div>
                  </Link>
                  {f.status === 'DRAFT' ? (
                    <StatusPill variant="secondary">Draft</StatusPill>
                  ) : f.hasUnpublishedChanges ? (
                    <StatusPill variant="warning">Unpublished changes</StatusPill>
                  ) : (
                    <StatusPill variant="success">Published v{f.publishedVersion}</StatusPill>
                  )}
                  <Switch
                    checked={f.enabled}
                    disabled={f.status === 'DRAFT'}
                    onCheckedChange={(v) =>
                      act(() => patch(`/flows/${f.id}`, { enabled: v }), v ? 'Flow is on' : 'Flow is off')
                    }
                    aria-label={`Turn ${f.name} on or off`}
                  />
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <IconButton label="More" size="sm">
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
                          confirm(`Delete "${f.name}"? Running chats will stop.`) &&
                          act(() => del(`/flows/${f.id}`), 'Deleted')
                        }
                      >
                        <Trash2 /> Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              ))}
            </div>
          )}
        </SectionCard>
        <SectionCard title="Usage">
          {data ? (
            <UsageMeter
              label="Flows"
              used={data.usage.used}
              limit={data.usage.limit ?? Number.POSITIVE_INFINITY}
            />
          ) : (
            <Skeleton className="h-10" />
          )}
        </SectionCard>
      </div>

      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New flow</DialogTitle>
            <DialogDescription>Start blank or from a template.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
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
                  className={`rounded-lg border p-3 text-left text-sm transition-colors hover:border-primary ${(template ?? '') === t.id ? 'border-primary bg-primary-tint' : ''}`}
                  aria-pressed={(template ?? '') === t.id}
                >
                  <div className="font-semibold">{t.name}</div>
                  <div className="text-xs text-muted-foreground">{t.description}</div>
                </button>
              ))}
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setCreating(false)}>
              Cancel
            </Button>
            <Button onClick={create}>Create</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
