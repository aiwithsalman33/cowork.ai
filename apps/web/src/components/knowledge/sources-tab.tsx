'use client';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  Eye,
  FileSpreadsheet,
  FileText,
  Link2,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
  Library,
  type LucideIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import type { KnowledgeDocumentDTO } from '@cowork/shared/types';
import { StatusPill, Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Button, IconButton } from '@/components/ui/button';
import { EmptyState, Skeleton } from '@/components/ui/misc';
import { Sheet } from '@/components/ui/data';
import { ApiError, del, get, patch, post } from '@/lib/api';
import { formatNumber, timeAgo } from '@/lib/utils';

export type ProductSourceRow = {
  id: string;
  name: string;
  kind: 'GOOGLE_SHEET' | 'PUBLIC_CSV' | 'FILE_UPLOAD';
  status: 'PENDING' | 'SYNCING' | 'READY' | 'FAILED';
  rowCount: number;
  error: string | null;
  autoSync: boolean;
  lastSyncedAt: string | null;
  createdAt: string;
};
type Usage = { used: number; limit: number };
export type SourcesRes = {
  documents: KnowledgeDocumentDTO[];
  productSources: ProductSourceRow[];
  usage: { docs: Usage; chars: Usage; productSources: Usage; rows: Usage };
};
type Preview = {
  document: KnowledgeDocumentDTO;
  chunks: { ord: number; heading: string | null; content: string }[];
};

type Row = {
  key: string;
  id: string;
  type: 'doc' | 'catalogue';
  icon: LucideIcon;
  name: string;
  kindLabel: string;
  purpose: 'Information' | 'Products';
  size: string;
  status: 'PROCESSING' | 'READY' | 'FAILED';
  error: string | null;
  enabled: boolean | null;
  syncable: boolean;
  synced: string | null;
  createdAt: string;
};

function rows(data: SourcesRes): Row[] {
  const docs: Row[] = data.documents.map((d) => ({
    key: `d-${d.id}`,
    id: d.id,
    type: 'doc',
    icon: d.sourceKind === 'FILE' ? FileText : d.sourceKind === 'SHEET_FILE' ? FileSpreadsheet : Link2,
    name: d.name,
    kindLabel: {
      FILE: 'Document',
      SHEET_FILE: 'Spreadsheet file',
      GOOGLE_SHEET: 'Google Sheet',
      PUBLIC_SHEET: 'Public sheet',
    }[d.sourceKind],
    purpose: 'Information',
    size:
      d.rowCount != null
        ? `${formatNumber(d.rowCount)} rows`
        : d.pages
          ? `${d.pages} pages`
          : `${formatNumber(d.charCount)} chars`,
    status: d.status,
    error: d.error,
    enabled: d.enabled,
    syncable: d.sourceKind === 'GOOGLE_SHEET' || d.sourceKind === 'PUBLIC_SHEET',
    synced: d.lastSyncedAt,
    createdAt: d.createdAt,
  }));
  const cats: Row[] = data.productSources.map((s) => ({
    key: `p-${s.id}`,
    id: s.id,
    type: 'catalogue',
    icon: s.kind === 'FILE_UPLOAD' ? FileSpreadsheet : Link2,
    name: s.name,
    kindLabel:
      s.kind === 'FILE_UPLOAD'
        ? 'Spreadsheet file'
        : s.kind === 'GOOGLE_SHEET'
          ? 'Google Sheet'
          : 'Public sheet',
    purpose: 'Products',
    size: `${formatNumber(s.rowCount)} products`,
    status: s.status === 'READY' ? 'READY' : s.status === 'FAILED' ? 'FAILED' : 'PROCESSING',
    error: s.error,
    enabled: null,
    syncable: s.kind !== 'FILE_UPLOAD',
    synced: s.lastSyncedAt,
    createdAt: s.createdAt,
  }));
  return [...docs, ...cats].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function SourcesTab({
  data,
  loading,
  onAdd,
}: {
  data?: SourcesRes;
  loading: boolean;
  onAdd: () => void;
}) {
  const qc = useQueryClient();
  const [preview, setPreview] = useState<Preview | null>(null);
  const reload = () => {
    qc.invalidateQueries({ queryKey: ['knowledge-sources'] });
    qc.invalidateQueries({ queryKey: ['products'] });
  };
  async function act(fn: () => Promise<unknown>, ok?: string) {
    try {
      await fn();
      if (ok) toast.success(ok);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Something went wrong');
    }
    reload();
  }

  if (loading) return <Skeleton className="h-48 rounded-2xl" />;
  const list = data ? rows(data) : [];
  if (!list.length)
    return (
      <EmptyState
        icon={Library}
        title="No sources yet"
        description="Add a document, a spreadsheet or a Google Sheet so your agent can answer from it."
        action={
          <Button onClick={onAdd}>
            <Plus /> Add knowledge
          </Button>
        }
      />
    );

  return (
    <>
      <ul className="divide-y rounded-2xl border bg-surface">
        {list.map((r) => (
          <li key={r.key} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-tint text-primary">
              <r.icon className="h-[18px] w-[18px]" strokeWidth={1.75} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="truncate font-medium">{r.name}</span>
                <Badge variant={r.purpose === 'Products' ? 'violet' : 'teal'}>{r.purpose}</Badge>
              </div>
              <div className="text-xs text-muted-foreground">
                {r.kindLabel} · {r.size}
                {r.synced ? ` · synced ${timeAgo(r.synced)}` : ` · added ${timeAgo(r.createdAt)}`}
              </div>
              {r.error && (
                <div className={`mt-1 text-xs ${r.status === 'FAILED' ? 'text-danger' : 'text-amber-800'}`}>
                  {r.error}
                </div>
              )}
            </div>
            {r.status === 'PROCESSING' ? (
              <StatusPill variant="info">
                <Loader2 className="animate-spin" /> Reading
              </StatusPill>
            ) : r.status === 'FAILED' ? (
              <StatusPill variant="danger">Failed</StatusPill>
            ) : (
              <StatusPill variant={r.enabled === false ? 'secondary' : 'success'}>
                {r.enabled === false ? 'Off' : 'In use'}
              </StatusPill>
            )}
            <div className="flex items-center gap-1">
              {r.enabled !== null && r.status === 'READY' && (
                <Switch
                  checked={r.enabled}
                  onCheckedChange={(v) => act(() => patch(`/knowledge/documents/${r.id}`, { enabled: v }))}
                  aria-label={`Use ${r.name}`}
                />
              )}
              {r.syncable && (
                <IconButton
                  label="Sync now"
                  size="sm"
                  onClick={() =>
                    act(
                      () =>
                        post(
                          r.type === 'doc'
                            ? `/knowledge/documents/${r.id}/sync`
                            : `/products/sources/${r.id}/sync`,
                        ),
                      'Sync started',
                    )
                  }
                >
                  <RefreshCw />
                </IconButton>
              )}
              {r.type === 'doc' && r.status === 'READY' && (
                <IconButton
                  label="Preview"
                  size="sm"
                  onClick={async () => setPreview(await get<Preview>(`/knowledge/documents/${r.id}/preview`))}
                >
                  <Eye />
                </IconButton>
              )}
              <IconButton
                label="Delete"
                size="sm"
                onClick={() =>
                  confirm(`Delete "${r.name}"? The agent will stop using it.`) &&
                  act(
                    () =>
                      del(r.type === 'doc' ? `/knowledge/documents/${r.id}` : `/products/sources/${r.id}`),
                    'Deleted',
                  )
                }
              >
                <Trash2 />
              </IconButton>
            </div>
          </li>
        ))}
      </ul>
      <Sheet
        open={!!preview}
        onOpenChange={(o) => !o && setPreview(null)}
        title={preview?.document.name ?? ''}
        description={
          preview ? `First ${preview.chunks.length} of ${preview.document.chunkCount} sections` : undefined
        }
      >
        <div className="space-y-3">
          {preview?.chunks.map((c) => (
            <div key={c.ord} className="rounded-xl bg-surface-muted p-3 text-sm">
              {c.heading && <div className="mb-1 font-semibold">{c.heading}</div>}
              <p className="whitespace-pre-wrap text-muted-foreground">{c.content}</p>
            </div>
          ))}
        </div>
      </Sheet>
    </>
  );
}
