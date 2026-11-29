'use client';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, Package, Plus, RefreshCw, Search, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  PRODUCT_FIELDS,
  type AgentSheetDTO,
  type ProductColumnMap,
  type ProductDTO,
  type ProductSourceDTO,
} from '@cowork/shared';
import { SectionCard } from '@/components/ui/card';
import { StatusPill } from '@/components/ui/badge';
import { Button, IconButton } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { EmptyState, Skeleton } from '@/components/ui/misc';
import { DataTable, Sheet, UsageMeter } from '@/components/ui/data';
import { RadioGroup, RadioGroupItem } from '@/components/ui/form-controls';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ApiError, del, get, patch, post } from '@/lib/api';
import { timeAgo } from '@/lib/utils';

type Usage = { used: number; limit: number };
type ListRes = { sources: ProductSourceDTO[]; usage: { sources: Usage; rows: Usage } };
type PreviewRes = { headers: string[]; rows: string[][]; columnMap: ProductColumnMap };

const KEY = ['product-sources'];
const FIELD_LABEL: Record<(typeof PRODUCT_FIELDS)[number], string> = {
  name: 'Name *',
  price: 'Price',
  currency: 'Currency',
  sku: 'SKU / code',
  stock: 'Stock',
  category: 'Category',
  description: 'Description',
  imageUrl: 'Image URL',
};
const NONE = '__none__';

const money = (p: ProductDTO) =>
  p.price == null
    ? '—'
    : p.currency === 'INR' || !p.currency
      ? `₹${p.price.toLocaleString('en-IN')}`
      : `${p.currency} ${p.price.toLocaleString('en-IN')}`;

export function ProductsTab() {
  const qc = useQueryClient();
  const [adding, setAdding] = useState<{ sheet?: string; tab?: string | null } | null>(null);
  const [q, setQ] = useState('');
  const { data, isLoading } = useQuery({
    queryKey: KEY,
    queryFn: () => get<ListRes>('/products/sources'),
    refetchInterval: (x) =>
      x.state.data?.sources.some((s) => s.status === 'SYNCING' || s.status === 'PENDING') ? 3000 : false,
  });
  const products = useQuery({
    queryKey: ['products', q, data?.usage.rows.used],
    queryFn: () => post<{ products: ProductDTO[] }>('/products/search', { query: q }),
    enabled: !!data?.usage.rows.used,
  });
  const lookupSheets = useQuery({
    queryKey: ['sheets'],
    queryFn: () => get<{ sheets: AgentSheetDTO[] }>('/sheets'),
    retry: false,
  });
  const reload = () => qc.invalidateQueries({ queryKey: KEY });

  async function act(fn: () => Promise<unknown>, ok?: string) {
    try {
      await fn();
      if (ok) toast.success(ok);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Something went wrong');
    }
    reload();
  }

  const unused = (lookupSheets.data?.sheets ?? []).filter(
    (s) => s.purpose === 'LOOKUP' && !data?.sources.some((p) => p.url?.includes(s.spreadsheetId)),
  );
  const full = data ? data.usage.sources.used >= data.usage.sources.limit : true;

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_300px]">
      <div className="grid min-w-0 gap-5">
        <SectionCard
          title="Product catalogues"
          description="Sync products from a Google Sheet. The agent quotes names, prices and stock from here."
          actions={
            <Button size="sm" onClick={() => setAdding({})} disabled={full}>
              <Plus /> Add catalogue
            </Button>
          }
        >
          {isLoading ? (
            <Skeleton className="h-16" />
          ) : !data?.sources.length ? (
            <EmptyState
              icon={Package}
              title="No product catalogue yet"
              description="Use a Google Sheet with columns like Product, Price, Stock."
            />
          ) : (
            <div className="divide-y rounded-lg border">
              {data.sources.map((s) => (
                <div key={s.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-sm font-medium">
                      {s.name}
                      {s.url && (
                        <a
                          href={s.url}
                          target="_blank"
                          rel="noreferrer"
                          aria-label="Open sheet"
                          className="text-muted-foreground hover:text-foreground"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {s.kind === 'PUBLIC_CSV' ? 'Public sheet' : 'Google Sheet'} · {s.rowCount} products
                      {s.lastSyncedAt ? ` · synced ${timeAgo(s.lastSyncedAt)}` : ''}
                    </div>
                    {s.error && (
                      <div
                        className={`mt-1 text-xs ${s.status === 'FAILED' ? 'text-danger' : 'text-amber-800'}`}
                      >
                        {s.error}
                      </div>
                    )}
                  </div>
                  <StatusPill
                    variant={s.status === 'READY' ? 'success' : s.status === 'FAILED' ? 'danger' : 'info'}
                  >
                    {s.status === 'READY' ? 'Synced' : s.status === 'FAILED' ? 'Failed' : 'Syncing'}
                  </StatusPill>
                  <label className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Switch
                      checked={s.autoSync}
                      onCheckedChange={(v) => act(() => patch(`/products/sources/${s.id}`, { autoSync: v }))}
                      aria-label="Sync every 30 minutes"
                    />
                    Auto
                  </label>
                  <IconButton
                    label="Sync now"
                    size="sm"
                    onClick={() => act(() => post(`/products/sources/${s.id}/sync`), 'Sync started')}
                  >
                    <RefreshCw />
                  </IconButton>
                  <IconButton
                    label="Delete"
                    size="sm"
                    onClick={() =>
                      confirm(`Delete "${s.name}" and its products?`) &&
                      act(() => del(`/products/sources/${s.id}`))
                    }
                  >
                    <Trash2 />
                  </IconButton>
                </div>
              ))}
            </div>
          )}
          {unused.length > 0 && !full && (
            <div className="mt-4 rounded-lg bg-primary-tint p-3 text-sm">
              <div className="mb-2 font-medium">Use one of your lookup sheets as the catalogue</div>
              <div className="flex flex-wrap gap-2">
                {unused.map((s) => (
                  <Button
                    key={s.id}
                    size="sm"
                    variant="outline"
                    onClick={() => setAdding({ sheet: s.spreadsheetId, tab: s.tab })}
                  >
                    {s.name}
                  </Button>
                ))}
              </div>
            </div>
          )}
        </SectionCard>

        {!!data?.usage.rows.used && (
          <SectionCard
            title="Products"
            description="What the agent can find. Try a search like a customer would."
          >
            <div className="relative mb-3">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search products"
                className="pl-9"
                maxLength={300}
                aria-label="Search products"
              />
            </div>
            <DataTable
              rows={products.data?.products ?? []}
              loading={products.isLoading}
              rowKey={(p) => `${p.sku ?? ''}-${p.name}`}
              pageSize={10}
              columns={[
                {
                  key: 'name',
                  header: 'Product',
                  cell: (p) => <span className="font-medium">{p.name}</span>,
                  sortValue: (p) => p.name,
                },
                {
                  key: 'price',
                  header: 'Price',
                  cell: money,
                  sortValue: (p) => p.price ?? -1,
                  className: 'tabular whitespace-nowrap',
                },
                {
                  key: 'stock',
                  header: 'Stock',
                  cell: (p) =>
                    p.stock === 0 ? <StatusPill variant="danger">Out</StatusPill> : (p.stock ?? '—'),
                  className: 'tabular',
                },
                {
                  key: 'category',
                  header: 'Category',
                  cell: (p) => p.category ?? '—',
                  className: 'hidden sm:table-cell',
                },
                {
                  key: 'sku',
                  header: 'SKU',
                  cell: (p) => <span className="font-mono text-xs">{p.sku ?? '—'}</span>,
                  className: 'hidden md:table-cell',
                },
              ]}
            />
          </SectionCard>
        )}
      </div>

      <SectionCard title="Usage">
        {data ? (
          <div className="space-y-4">
            <UsageMeter label="Catalogues" used={data.usage.sources.used} limit={data.usage.sources.limit} />
            <UsageMeter label="Products" used={data.usage.rows.used} limit={data.usage.rows.limit} />
          </div>
        ) : (
          <Skeleton className="h-16" />
        )}
      </SectionCard>

      {adding && <AddSource initial={adding} onClose={() => setAdding(null)} onSaved={reload} />}
    </div>
  );
}

function AddSource({
  initial,
  onClose,
  onSaved,
}: {
  initial: { sheet?: string; tab?: string | null };
  onClose: () => void;
  onSaved: () => void;
}) {
  const [kind, setKind] = useState<'GOOGLE_SHEET' | 'PUBLIC_CSV'>(
    initial.sheet ? 'GOOGLE_SHEET' : 'PUBLIC_CSV',
  );
  const [link, setLink] = useState(initial.sheet ?? '');
  const [tab, setTab] = useState(initial.tab ?? '');
  const [headerRow, setHeaderRow] = useState(1);
  const [name, setName] = useState('Products');
  const [preview, setPreview] = useState<PreviewRes | null>(null);
  const [map, setMap] = useState<ProductColumnMap>({});
  const [busy, setBusy] = useState(false);

  const target = kind === 'PUBLIC_CSV' ? { kind, url: link } : { kind, sheet: link, ...(tab ? { tab } : {}) };

  async function loadPreview() {
    setBusy(true);
    try {
      const res = await post<PreviewRes>('/products/preview', { ...target, headerRow });
      setPreview(res);
      setMap(res.columnMap);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not read the sheet');
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    setBusy(true);
    try {
      await post('/products/sources', { ...target, headerRow, name, columnMap: map, autoSync: true });
      toast.success('Catalogue added. Syncing…');
      onSaved();
      onClose();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not save');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open
      onOpenChange={(o) => !o && onClose()}
      title="Add product catalogue"
      description="Products sync every 30 minutes, or when you press Sync now."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          {preview ? (
            <Button onClick={save} loading={busy} disabled={!map.name}>
              Save and sync
            </Button>
          ) : (
            <Button onClick={loadPreview} loading={busy} disabled={link.trim().length < 10}>
              Preview
            </Button>
          )}
        </>
      }
    >
      <div className="grid gap-4">
        <RadioGroup
          value={kind}
          onValueChange={(v) => {
            setKind(v as typeof kind);
            setPreview(null);
          }}
        >
          <label className="flex items-start gap-2 text-sm">
            <RadioGroupItem value="PUBLIC_CSV" className="mt-0.5" />
            <span>
              <span className="font-medium">Public Google Sheet</span>
              <span className="block text-xs text-muted-foreground">
                Share → “Anyone with the link can view”.
              </span>
            </span>
          </label>
          <label className="flex items-start gap-2 text-sm">
            <RadioGroupItem value="GOOGLE_SHEET" className="mt-0.5" />
            <span>
              <span className="font-medium">Private sheet via my Google connection</span>
              <span className="block text-xs text-muted-foreground">
                Needs Google connected with Sheets access.
              </span>
            </span>
          </label>
        </RadioGroup>
        <div className="grid gap-1.5">
          <Label htmlFor="ps-link">Sheet link</Label>
          <Input
            id="ps-link"
            value={link}
            onChange={(e) => {
              setLink(e.target.value);
              setPreview(null);
            }}
            placeholder="https://docs.google.com/spreadsheets/d/…"
            maxLength={500}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          {kind === 'GOOGLE_SHEET' && (
            <div className="grid gap-1.5">
              <Label htmlFor="ps-tab">Tab (optional)</Label>
              <Input id="ps-tab" value={tab} onChange={(e) => setTab(e.target.value)} maxLength={100} />
            </div>
          )}
          <div className="grid gap-1.5">
            <Label htmlFor="ps-hr">Title row</Label>
            <Input
              id="ps-hr"
              type="number"
              min={1}
              max={20}
              value={headerRow}
              onChange={(e) => {
                setHeaderRow(Math.min(20, Math.max(1, Number(e.target.value) || 1)));
                setPreview(null);
              }}
            />
          </div>
        </div>

        {preview && (
          <>
            <div className="grid gap-1.5">
              <Label htmlFor="ps-name">Name</Label>
              <Input id="ps-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
            </div>
            <div className="rounded-lg border p-3">
              <div className="mb-2 text-sm font-medium">Which column is which?</div>
              <div className="grid gap-2">
                {PRODUCT_FIELDS.map((f) => (
                  <div key={f} className="grid grid-cols-[110px_1fr] items-center gap-2 text-sm">
                    <span className="text-muted-foreground">{FIELD_LABEL[f]}</span>
                    <Select
                      value={map[f] ?? NONE}
                      onValueChange={(v) => setMap((m) => ({ ...m, [f]: v === NONE ? undefined : v }))}
                    >
                      <SelectTrigger aria-label={FIELD_LABEL[f]}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NONE}>— not used —</SelectItem>
                        {preview.headers.filter(Boolean).map((h) => (
                          <SelectItem key={h} value={h}>
                            {h}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ))}
              </div>
            </div>
            <div className="overflow-x-auto rounded-lg border scrollbar-thin">
              <table className="w-full text-xs">
                <thead className="bg-surface-muted text-left">
                  <tr>
                    {preview.headers.map((h, i) => (
                      <th key={i} className="whitespace-nowrap px-2 py-1.5 font-semibold">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {preview.rows.map((r, i) => (
                    <tr key={i}>
                      {preview.headers.map((_, j) => (
                        <td key={j} className="max-w-40 truncate whitespace-nowrap px-2 py-1.5">
                          {r[j]}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </Sheet>
  );
}
