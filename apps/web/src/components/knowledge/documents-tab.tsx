'use client';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, FileText, Loader2, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import type { KnowledgeDocumentDTO } from '@cowork/shared';
import { SectionCard } from '@/components/ui/card';
import { StatusPill } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { IconButton } from '@/components/ui/button';
import { EmptyState, Skeleton } from '@/components/ui/misc';
import { FileDropzone, Sheet, UsageMeter } from '@/components/ui/data';
import { api, ApiError, del, get, patch } from '@/lib/api';
import { formatNumber, timeAgo } from '@/lib/utils';

type Usage = { used: number; limit: number };
type ListRes = { documents: KnowledgeDocumentDTO[]; usage: { docs: Usage; chars: Usage } };
type Preview = {
  document: KnowledgeDocumentDTO;
  chunks: { ord: number; heading: string | null; content: string }[];
};

const KEY = ['knowledge-docs'];
const kb = (n: number) =>
  n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`;

export function DocumentsTab() {
  const qc = useQueryClient();
  const [uploading, setUploading] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const { data, isLoading } = useQuery({
    queryKey: KEY,
    queryFn: () => get<ListRes>('/knowledge/documents'),
    // poll while something is still processing
    refetchInterval: (q) => (q.state.data?.documents.some((d) => d.status === 'PROCESSING') ? 3000 : false),
  });

  async function upload(files: File[]) {
    setUploading(true);
    try {
      for (const f of files) {
        const body = new FormData();
        body.append('file', f);
        await api('/knowledge/documents', { method: 'POST', body });
        toast.success(`${f.name} uploaded. Reading it now…`);
      }
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
      qc.invalidateQueries({ queryKey: KEY });
    }
  }

  async function toggle(d: KnowledgeDocumentDTO, enabled: boolean) {
    await patch(`/knowledge/documents/${d.id}`, { enabled }).catch(() => toast.error('Could not update'));
    qc.invalidateQueries({ queryKey: KEY });
  }

  async function remove(d: KnowledgeDocumentDTO) {
    if (!confirm(`Delete "${d.name}"? The agent will stop using it.`)) return;
    await del(`/knowledge/documents/${d.id}`).catch(() => toast.error('Could not delete'));
    qc.invalidateQueries({ queryKey: KEY });
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_300px]">
      <SectionCard
        title="Documents"
        description="PDF, DOCX, TXT or Markdown. The agent searches them when customers ask questions."
      >
        <FileDropzone
          accept=".pdf,.docx,.txt,.md,application/pdf,text/plain,text/markdown"
          maxBytes={10 * 1024 * 1024}
          hint="Up to 10 MB each · PDFs must have selectable text"
          onFiles={upload}
          disabled={uploading}
        />
        <div className="mt-5 divide-y rounded-lg border">
          {isLoading ? (
            <div className="space-y-2 p-4">
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="h-5 w-1/2" />
            </div>
          ) : !data?.documents.length ? (
            <EmptyState
              icon={FileText}
              title="No documents yet"
              description="Upload a price list, menu or policy."
            />
          ) : (
            data.documents.map((d) => (
              <div key={d.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <FileText className="h-5 w-5 shrink-0 text-primary" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{d.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {kb(d.sizeBytes)}
                    {d.pages ? ` · ${d.pages} pages` : ''}
                    {d.status === 'READY' && ` · ${formatNumber(d.charCount)} characters`} ·{' '}
                    {timeAgo(d.createdAt)}
                  </div>
                  {d.error && <div className="mt-1 text-xs text-danger">{d.error}</div>}
                </div>
                {d.status === 'PROCESSING' ? (
                  <StatusPill variant="info">
                    <Loader2 className="animate-spin" /> Reading
                  </StatusPill>
                ) : d.status === 'FAILED' ? (
                  <StatusPill variant="danger">Failed</StatusPill>
                ) : (
                  <StatusPill variant={d.enabled ? 'success' : 'secondary'}>
                    {d.enabled ? 'In use' : 'Off'}
                  </StatusPill>
                )}
                {d.status === 'READY' && (
                  <>
                    <Switch
                      checked={d.enabled}
                      onCheckedChange={(v) => toggle(d, v)}
                      aria-label={`Use ${d.name}`}
                    />
                    <IconButton
                      label="Preview"
                      size="sm"
                      onClick={async () =>
                        setPreview(await get<Preview>(`/knowledge/documents/${d.id}/preview`))
                      }
                    >
                      <Eye />
                    </IconButton>
                  </>
                )}
                <IconButton label="Delete" size="sm" onClick={() => remove(d)}>
                  <Trash2 />
                </IconButton>
              </div>
            ))
          )}
        </div>
      </SectionCard>
      <SectionCard title="Usage">
        {data ? (
          <div className="space-y-4">
            <UsageMeter label="Documents" used={data.usage.docs.used} limit={data.usage.docs.limit} />
            <UsageMeter label="Characters" used={data.usage.chars.used} limit={data.usage.chars.limit} />
          </div>
        ) : (
          <Skeleton className="h-16" />
        )}
      </SectionCard>
      <Sheet
        open={!!preview}
        onOpenChange={(o) => !o && setPreview(null)}
        title={preview?.document.name ?? ''}
        description={
          preview ? `First ${preview.chunks.length} of ${preview.document.chunkCount} sections` : undefined
        }
      >
        <div className="space-y-4">
          {preview?.chunks.map((c) => (
            <div key={c.ord} className="rounded-lg border bg-surface-muted p-3 text-sm">
              {c.heading && <div className="mb-1 font-semibold">{c.heading}</div>}
              <p className="whitespace-pre-wrap text-muted-foreground">{c.content}</p>
            </div>
          ))}
        </div>
      </Sheet>
    </div>
  );
}
