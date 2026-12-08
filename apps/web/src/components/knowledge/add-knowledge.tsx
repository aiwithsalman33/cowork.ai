'use client';
import { useState } from 'react';
import {
  ArrowLeft,
  FileSpreadsheet,
  FileText,
  Link2,
  Package,
  BookOpen,
  type LucideIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import { PRODUCT_FIELDS, type ProductColumnMap } from '@cowork/shared/constants';
import type { KnowledgePurpose } from '@cowork/shared/schemas';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FileDropzone } from '@/components/ui/data';
import { RadioGroup, RadioGroupItem } from '@/components/ui/form-controls';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { api, ApiError, post } from '@/lib/api';
import { cn } from '@/lib/utils';

type Source = 'document' | 'file' | 'sheet';
type Preview = {
  headers: string[];
  rows: string[][];
  columnMap: ProductColumnMap;
  sheets?: string[];
  totalRows?: number;
};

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

function BigOption({
  icon: Icon,
  title,
  text,
  onClick,
}: {
  icon: LucideIcon;
  title: string;
  text: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-start gap-4 rounded-2xl border bg-surface p-4 text-left transition-colors hover:border-primary hover:bg-primary-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary-tint text-primary">
        <Icon className="h-5 w-5" strokeWidth={1.75} />
      </span>
      <span>
        <span className="block font-semibold">{title}</span>
        <span className="block text-sm text-muted-foreground">{text}</span>
      </span>
    </button>
  );
}

function PurposePicker({
  value,
  onChange,
}: {
  value: KnowledgePurpose | null;
  onChange: (p: KnowledgePurpose) => void;
}) {
  const opts: { v: KnowledgePurpose; icon: LucideIcon; title: string; text: string }[] = [
    {
      v: 'INFORMATION',
      icon: BookOpen,
      title: 'Information',
      text: 'FAQs, policies, price lists the AI reads to answer questions.',
    },
    {
      v: 'PRODUCTS',
      icon: Package,
      title: 'Products',
      text: 'A catalogue the AI searches for price, stock and details.',
    },
  ];
  return (
    <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Use this as">
      {opts.map((o) => (
        <button
          key={o.v}
          type="button"
          role="radio"
          aria-checked={value === o.v}
          onClick={() => onChange(o.v)}
          className={cn(
            'rounded-xl border p-3 text-left transition-colors hover:border-primary',
            value === o.v && 'border-primary bg-primary-tint',
          )}
        >
          <span className="flex items-center gap-2 font-semibold">
            <o.icon className="h-4 w-4 text-primary" /> {o.title}
          </span>
          <span className="mt-1 block text-xs text-muted-foreground">{o.text}</span>
        </button>
      ))}
    </div>
  );
}

function ColumnMapper({
  preview,
  map,
  setMap,
}: {
  preview: Preview;
  map: ProductColumnMap;
  setMap: (m: ProductColumnMap) => void;
}) {
  return (
    <div className="grid gap-3">
      <div className="rounded-xl border p-3">
        <div className="mb-2 text-sm font-medium">Which column is which?</div>
        <div className="grid gap-2 sm:grid-cols-2">
          {PRODUCT_FIELDS.map((f) => (
            <div key={f} className="grid grid-cols-[96px_1fr] items-center gap-2 text-sm">
              <span className="text-muted-foreground">{FIELD_LABEL[f]}</span>
              <Select
                value={map[f] ?? NONE}
                onValueChange={(v) => setMap({ ...map, [f]: v === NONE ? undefined : v })}
              >
                <SelectTrigger aria-label={FIELD_LABEL[f]} className="h-8">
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
      <PreviewTable preview={preview} />
    </div>
  );
}

function PreviewTable({ preview }: { preview: Preview }) {
  return (
    <div className="max-h-56 overflow-auto rounded-xl border scrollbar-thin">
      <table className="w-full text-xs">
        <thead className="sticky top-0 bg-surface-muted text-left">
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
  );
}

/** "Add knowledge": Document, Spreadsheet file or Google Sheet link, then Products or Information. */
export function AddKnowledgeDialog({
  open,
  onOpenChange,
  onAdded,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onAdded: () => void;
}) {
  const [source, setSource] = useState<Source | null>(null);
  const [busy, setBusy] = useState(false);
  // spreadsheet file
  const [file, setFile] = useState<File | null>(null);
  const [sheet, setSheet] = useState<string | undefined>();
  const [headerRow, setHeaderRow] = useState(1);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [purpose, setPurpose] = useState<KnowledgePurpose | null>(null);
  const [map, setMap] = useState<ProductColumnMap>({});
  const [name, setName] = useState('');
  // sheet link
  const [linkKind, setLinkKind] = useState<'PUBLIC_CSV' | 'GOOGLE_SHEET'>('PUBLIC_CSV');
  const [link, setLink] = useState('');
  const [tab, setTab] = useState('');

  function reset() {
    setSource(null);
    setFile(null);
    setSheet(undefined);
    setHeaderRow(1);
    setPreview(null);
    setPurpose(null);
    setMap({});
    setName('');
    setLink('');
    setTab('');
  }
  const close = () => {
    onOpenChange(false);
    setTimeout(reset, 200);
  };
  const fail = (err: unknown, fallback: string) =>
    toast.error(err instanceof ApiError ? err.message : fallback);

  async function uploadDocuments(files: File[]) {
    setBusy(true);
    try {
      for (const f of files) {
        const body = new FormData();
        body.append('file', f);
        await api('/knowledge/documents', { method: 'POST', body });
      }
      toast.success(
        files.length > 1 ? 'Documents uploaded. Reading them now…' : 'Document uploaded. Reading it now…',
      );
      onAdded();
      close();
    } catch (err) {
      fail(err, 'Upload failed');
    } finally {
      setBusy(false);
    }
  }

  async function previewFile(f: File, opts: { sheet?: string; headerRow: number }) {
    setBusy(true);
    try {
      const body = new FormData();
      if (opts.sheet) body.append('sheet', opts.sheet);
      body.append('headerRow', String(opts.headerRow));
      body.append('file', f);
      const res = await api<Preview>('/knowledge/spreadsheets/preview', { method: 'POST', body });
      setPreview(res);
      setMap(res.columnMap);
      if (!opts.sheet && res.sheets?.length) setSheet(res.sheets[0]);
    } catch (err) {
      fail(err, 'Could not read the file');
      setPreview(null);
    } finally {
      setBusy(false);
    }
  }

  async function previewLink() {
    setBusy(true);
    try {
      const target =
        linkKind === 'PUBLIC_CSV'
          ? { kind: linkKind, url: link }
          : { kind: linkKind, sheet: link, ...(tab ? { tab } : {}) };
      const res = await post<Preview>('/products/preview', { ...target, headerRow });
      setPreview(res);
      setMap(res.columnMap);
    } catch (err) {
      fail(err, 'Could not read the sheet');
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!purpose) return;
    setBusy(true);
    try {
      if (source === 'file' && file) {
        const body = new FormData();
        body.append('purpose', purpose);
        body.append('name', name || file.name);
        body.append('headerRow', String(headerRow));
        if (sheet) body.append('sheet', sheet);
        if (purpose === 'PRODUCTS') body.append('columnMap', JSON.stringify(map));
        body.append('file', file);
        await api('/knowledge/spreadsheets', { method: 'POST', body });
      } else if (source === 'sheet') {
        const target =
          linkKind === 'PUBLIC_CSV'
            ? { kind: linkKind, url: link }
            : { kind: linkKind, sheet: link, ...(tab ? { tab } : {}) };
        if (purpose === 'PRODUCTS')
          await post('/products/sources', {
            ...target,
            name: (name || 'Products').slice(0, 60),
            headerRow,
            columnMap: map,
            autoSync: true,
          });
        else await post('/knowledge/sheets', { ...target, name: name || 'Google Sheet', headerRow });
      }
      toast.success(
        purpose === 'PRODUCTS' ? 'Catalogue added. Importing products…' : 'Source added. Reading it now…',
      );
      onAdded();
      close();
    } catch (err) {
      fail(err, 'Could not save');
    } finally {
      setBusy(false);
    }
  }

  const canSave = !!purpose && !!preview && (purpose === 'INFORMATION' || !!map.name);

  return (
    <Dialog open={open} onOpenChange={(o) => (o ? onOpenChange(true) : close())}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {source && (
              <button
                type="button"
                onClick={reset}
                aria-label="Back"
                className="rounded p-1 text-muted-foreground hover:text-foreground"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}
            {source === 'document'
              ? 'Upload documents'
              : source === 'file'
                ? 'Spreadsheet file'
                : source === 'sheet'
                  ? 'Google Sheet link'
                  : 'Add knowledge'}
          </DialogTitle>
          <DialogDescription>
            {source === null
              ? 'What would you like to add?'
              : source === 'document'
                ? 'PDF, Word (.docx), TXT or Markdown, up to 10 MB each.'
                : source === 'file'
                  ? 'CSV or Excel (.xlsx), up to 10 MB and 10,000 rows. The file itself is not stored.'
                  : 'A sheet shared as “Anyone with the link”, or a private sheet through your Google connection. Syncs every 30 minutes.'}
          </DialogDescription>
        </DialogHeader>

        {source === null && (
          <div className="grid gap-3">
            <BigOption
              icon={FileText}
              title="Document"
              text="Menus, policies, manuals and FAQs as PDF, DOCX, TXT or MD."
              onClick={() => setSource('document')}
            />
            <BigOption
              icon={FileSpreadsheet}
              title="Spreadsheet file"
              text="A CSV or Excel file: a product list or rows of information."
              onClick={() => setSource('file')}
            />
            <BigOption
              icon={Link2}
              title="Google Sheet link"
              text="Keep the AI in sync with a live Google Sheet."
              onClick={() => setSource('sheet')}
            />
          </div>
        )}

        {source === 'document' && (
          <FileDropzone
            accept=".pdf,.docx,.txt,.md,application/pdf,text/plain,text/markdown"
            maxBytes={10 * 1024 * 1024}
            hint="PDFs must have selectable text (scans can’t be read)"
            onFiles={uploadDocuments}
            disabled={busy}
          />
        )}

        {source === 'file' && (
          <div className="grid gap-4">
            {!file ? (
              <FileDropzone
                accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                maxBytes={10 * 1024 * 1024}
                hint="Old .xls files: save as .xlsx or .csv first"
                onFiles={(fs) => {
                  const f = fs[0];
                  if (!f) return;
                  setFile(f);
                  setName(f.name.replace(/\.(csv|xlsx)$/i, ''));
                  void previewFile(f, { headerRow: 1 });
                }}
                disabled={busy}
              />
            ) : (
              <div className="flex flex-wrap items-end gap-3 rounded-xl bg-surface-muted p-3 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{file.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {preview?.totalRows !== undefined
                      ? `${preview.totalRows.toLocaleString('en-IN')} rows`
                      : 'Reading…'}
                  </div>
                </div>
                {!!preview?.sheets?.length && (
                  <div className="grid gap-1">
                    <Label htmlFor="ak-sheet" className="text-xs">
                      Sheet
                    </Label>
                    <Select
                      value={sheet}
                      onValueChange={(v) => {
                        setSheet(v);
                        void previewFile(file, { sheet: v, headerRow });
                      }}
                    >
                      <SelectTrigger id="ak-sheet" className="h-8 w-40">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {preview.sheets.map((s) => (
                          <SelectItem key={s} value={s}>
                            {s}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
                <div className="grid gap-1">
                  <Label htmlFor="ak-hr" className="text-xs">
                    Title row
                  </Label>
                  <Input
                    id="ak-hr"
                    type="number"
                    min={1}
                    max={20}
                    value={headerRow}
                    className="h-8 w-20"
                    onChange={(e) => {
                      const v = Math.min(20, Math.max(1, Number(e.target.value) || 1));
                      setHeaderRow(v);
                      void previewFile(file, { sheet, headerRow: v });
                    }}
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {source === 'sheet' && (
          <div className="grid gap-4">
            <RadioGroup
              value={linkKind}
              onValueChange={(v) => {
                setLinkKind(v as typeof linkKind);
                setPreview(null);
              }}
              className="grid gap-2 sm:grid-cols-2"
            >
              <label className="flex items-start gap-2 rounded-xl border p-3 text-sm">
                <RadioGroupItem value="PUBLIC_CSV" className="mt-0.5" />
                <span>
                  <span className="font-medium">Public link</span>
                  <span className="block text-xs text-muted-foreground">
                    Share → Anyone with the link can view.
                  </span>
                </span>
              </label>
              <label className="flex items-start gap-2 rounded-xl border p-3 text-sm">
                <RadioGroupItem value="GOOGLE_SHEET" className="mt-0.5" />
                <span>
                  <span className="font-medium">My Google account</span>
                  <span className="block text-xs text-muted-foreground">
                    Private sheets, needs Google connected.
                  </span>
                </span>
              </label>
            </RadioGroup>
            <div className="grid gap-3 sm:grid-cols-[1fr_120px_90px] sm:items-end">
              <div className="grid gap-1.5">
                <Label htmlFor="ak-link">Sheet link</Label>
                <Input
                  id="ak-link"
                  value={link}
                  onChange={(e) => {
                    setLink(e.target.value);
                    setPreview(null);
                  }}
                  placeholder="https://docs.google.com/spreadsheets/d/…"
                  maxLength={500}
                />
              </div>
              {linkKind === 'GOOGLE_SHEET' ? (
                <div className="grid gap-1.5">
                  <Label htmlFor="ak-tab">Tab</Label>
                  <Input
                    id="ak-tab"
                    value={tab}
                    onChange={(e) => setTab(e.target.value)}
                    maxLength={100}
                    placeholder="optional"
                  />
                </div>
              ) : (
                <span />
              )}
              <div className="grid gap-1.5">
                <Label htmlFor="ak-hr2">Title row</Label>
                <Input
                  id="ak-hr2"
                  type="number"
                  min={1}
                  max={20}
                  value={headerRow}
                  onChange={(e) => setHeaderRow(Math.min(20, Math.max(1, Number(e.target.value) || 1)))}
                />
              </div>
            </div>
            {!preview && (
              <Button
                variant="outline"
                onClick={previewLink}
                loading={busy}
                disabled={link.trim().length < 10}
                className="justify-self-start"
              >
                Preview
              </Button>
            )}
          </div>
        )}

        {(source === 'file' || source === 'sheet') && preview && (
          <div className="grid gap-4">
            <div className="grid gap-1.5">
              <Label>Use this as</Label>
              <PurposePicker value={purpose} onChange={setPurpose} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="ak-name">Name</Label>
              <Input
                id="ak-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={purpose === 'PRODUCTS' ? 60 : 200}
                placeholder="e.g. Price list"
              />
            </div>
            {purpose === 'PRODUCTS' ? (
              <ColumnMapper preview={preview} map={map} setMap={setMap} />
            ) : (
              <>
                <p className="text-xs text-muted-foreground">
                  Each row becomes “Column: value” lines the AI can search.
                </p>
                <PreviewTable preview={preview} />
              </>
            )}
          </div>
        )}

        {(source === 'file' || source === 'sheet') && (
          <DialogFooter>
            <Button variant="ghost" onClick={close}>
              Cancel
            </Button>
            <Button onClick={save} loading={busy} disabled={!canSave}>
              Add {purpose === 'PRODUCTS' ? 'catalogue' : 'source'}
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
