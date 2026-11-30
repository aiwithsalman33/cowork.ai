'use client';
import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  TrendingDown,
  TrendingUp,
  UploadCloud,
  X,
} from 'lucide-react';
import { Card } from './card';
import { Skeleton } from './misc';
import { cn, formatNumber } from '@/lib/utils';

/* ---------- StatCard ---------- */
export function StatCard({
  label,
  value,
  delta,
  icon: Icon,
  sparkline,
  className,
}: {
  label: string;
  value: React.ReactNode;
  /** percent change vs. previous period */
  delta?: number | null;
  icon?: React.ComponentType<{ className?: string }>;
  sparkline?: React.ReactNode;
  className?: string;
}) {
  return (
    <Card className={cn('p-5', className)}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm text-muted-foreground">{label}</span>
        {Icon && (
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-primary-tint text-primary">
            <Icon className="h-[18px] w-[18px]" />
          </span>
        )}
      </div>
      <div className="mt-2 flex items-end justify-between gap-3">
        <div className="tabular font-display text-2xl font-semibold">{value}</div>
        {sparkline && <div className="h-8 w-24">{sparkline}</div>}
      </div>
      {delta != null && (
        <div
          className={cn(
            'mt-1 inline-flex items-center gap-1 text-xs font-medium',
            delta >= 0 ? 'text-primary' : 'text-danger',
          )}
        >
          {delta >= 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
          {delta >= 0 ? '+' : ''}
          {delta.toFixed(1)}% vs last period
        </div>
      )}
    </Card>
  );
}

/* ---------- UsageMeter ---------- */
export function UsageMeter({ label, used, limit }: { label: string; used: number; limit: number | null }) {
  const pct = limit ? Math.min(100, (used / limit) * 100) : 0;
  const tone = pct >= 90 ? 'bg-danger' : pct >= 75 ? 'bg-warning' : 'bg-primary';
  return (
    <div>
      <div className="mb-1.5 flex justify-between text-sm">
        <span>{label}</span>
        <span className="tabular text-muted-foreground">
          {formatNumber(used)} / {limit == null ? 'Unlimited' : formatNumber(limit)}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuenow={Math.round(pct)}
        aria-valuemin={0}
        aria-valuemax={100}
        className="h-2 overflow-hidden rounded-full bg-surface-muted"
      >
        <div
          className={cn('h-full rounded-full transition-all duration-500', tone)}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

/* ---------- KeyValue ---------- */
export function KeyValue({
  items,
  className,
}: {
  items: { label: string; value: React.ReactNode }[];
  className?: string;
}) {
  return (
    <dl className={cn('grid gap-3 text-sm sm:grid-cols-[160px_1fr]', className)}>
      {items.map((i) => (
        <React.Fragment key={i.label}>
          <dt className="text-muted-foreground">{i.label}</dt>
          <dd className="min-w-0 break-words font-medium">{i.value}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
}

/* ---------- DataTable ---------- */
export interface Column<T> {
  key: string;
  header: string;
  cell: (row: T) => React.ReactNode;
  /** value used for sorting; column is sortable when given */
  sortValue?: (row: T) => string | number;
  className?: string;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  loading,
  empty,
  pageSize = 20,
  onRowClick,
}: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  loading?: boolean;
  empty?: React.ReactNode;
  pageSize?: number;
  onRowClick?: (row: T) => void;
}) {
  const [sort, setSort] = React.useState<{ key: string; dir: 1 | -1 } | null>(null);
  const [page, setPage] = React.useState(0);
  const sorted = React.useMemo(() => {
    const col = sort && columns.find((c) => c.key === sort.key);
    if (!col?.sortValue) return rows;
    const sv = col.sortValue;
    return [...rows].sort((a, b) => (sv(a) > sv(b) ? 1 : sv(a) < sv(b) ? -1 : 0) * sort!.dir);
  }, [rows, sort, columns]);
  const pages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const current = Math.min(page, pages - 1);
  const visible = sorted.slice(current * pageSize, (current + 1) * pageSize);

  return (
    <div className="overflow-hidden rounded-xl border bg-surface">
      <div className="max-h-[70vh] overflow-auto scrollbar-thin">
        <table className="w-full text-sm">
          <thead className="sticky top-0 z-10 bg-surface-muted text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            <tr>
              {columns.map((c) => (
                <th
                  key={c.key}
                  scope="col"
                  className={cn('whitespace-nowrap px-4 py-3', c.className)}
                  aria-sort={sort?.key === c.key ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}
                >
                  {c.sortValue ? (
                    <button
                      className="inline-flex cursor-pointer items-center gap-1 uppercase hover:text-foreground"
                      onClick={() =>
                        setSort((s) =>
                          s?.key === c.key
                            ? { key: c.key, dir: s.dir === 1 ? -1 : 1 }
                            : { key: c.key, dir: 1 },
                        )
                      }
                    >
                      {c.header}
                      {sort?.key === c.key &&
                        (sort.dir === 1 ? (
                          <ArrowUp className="h-3 w-3" />
                        ) : (
                          <ArrowDown className="h-3 w-3" />
                        ))}
                    </button>
                  ) : (
                    c.header
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            {loading
              ? Array.from({ length: 4 }).map((_, i) => (
                  <tr key={i}>
                    {columns.map((c) => (
                      <td key={c.key} className="px-4 py-3">
                        <Skeleton className="h-4 w-full max-w-40" />
                      </td>
                    ))}
                  </tr>
                ))
              : visible.map((r) => (
                  <tr
                    key={rowKey(r)}
                    onClick={onRowClick ? () => onRowClick(r) : undefined}
                    className={cn('transition-colors hover:bg-primary-tint', onRowClick && 'cursor-pointer')}
                  >
                    {columns.map((c) => (
                      <td key={c.key} className={cn('px-4 py-3', c.className)}>
                        {c.cell(r)}
                      </td>
                    ))}
                  </tr>
                ))}
            {!loading && rows.length === 0 && (
              <tr>
                <td colSpan={columns.length} className="px-4 py-10 text-center text-muted-foreground">
                  {empty ?? 'Nothing here yet.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <div className="flex items-center justify-between border-t px-4 py-2 text-xs text-muted-foreground">
          <span className="tabular">
            Page {current + 1} of {pages}
          </span>
          <div className="flex gap-1">
            <button
              aria-label="Previous page"
              disabled={current === 0}
              onClick={() => setPage(current - 1)}
              className="cursor-pointer rounded-md p-1.5 hover:bg-surface-muted disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              aria-label="Next page"
              disabled={current >= pages - 1}
              onClick={() => setPage(current + 1)}
              className="cursor-pointer rounded-md p-1.5 hover:bg-surface-muted disabled:opacity-40"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------- Sheet (side panel) ---------- */
export function Sheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-foreground/30" />
        <DialogPrimitive.Content className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col bg-surface shadow-lg">
          <div className="flex items-start justify-between gap-3 border-b px-5 py-4">
            <div>
              <DialogPrimitive.Title className="font-display text-base font-semibold">
                {title}
              </DialogPrimitive.Title>
              {description && (
                <DialogPrimitive.Description className="text-sm text-muted-foreground">
                  {description}
                </DialogPrimitive.Description>
              )}
            </div>
            <DialogPrimitive.Close
              className="cursor-pointer rounded-md p-1 opacity-60 hover:opacity-100"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </DialogPrimitive.Close>
          </div>
          <div className="flex-1 overflow-y-auto p-5 scrollbar-thin">{children}</div>
          {footer && <div className="flex justify-end gap-2 border-t px-5 py-3">{footer}</div>}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/* ---------- FileDropzone ---------- */
export function FileDropzone({
  accept,
  maxBytes,
  onFiles,
  hint,
  disabled,
}: {
  accept?: string;
  maxBytes?: number;
  onFiles: (files: File[]) => void;
  hint?: string;
  disabled?: boolean;
}) {
  const [over, setOver] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const input = React.useRef<HTMLInputElement>(null);
  const take = (list: FileList | null) => {
    if (!list) return;
    const files = Array.from(list);
    const big = maxBytes ? files.find((f) => f.size > maxBytes) : undefined;
    if (big) {
      setError(`${big.name} is larger than ${Math.round(maxBytes! / 1024 / 1024)} MB`);
      return;
    }
    setError(null);
    onFiles(files);
  };
  return (
    <div>
      <button
        type="button"
        disabled={disabled}
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          take(e.dataTransfer.files);
        }}
        className={cn(
          'flex w-full cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed px-6 py-8 text-center transition-colors disabled:cursor-not-allowed disabled:opacity-50',
          over ? 'border-primary bg-primary-tint' : 'border-border-strong hover:bg-surface-muted',
        )}
      >
        <UploadCloud className="h-6 w-6 text-primary" />
        <span className="text-sm font-medium">Drop files here or click to browse</span>
        {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
      </button>
      <input ref={input} type="file" accept={accept} multiple hidden onChange={(e) => take(e.target.files)} />
      {error && (
        <p role="alert" className="mt-2 text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
