'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ImageOff, Package, Plus, Search } from 'lucide-react';
import type { ProductDTO } from '@cowork/shared/types';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { EmptyState, Skeleton } from '@/components/ui/misc';
import { post } from '@/lib/api';
import { cn } from '@/lib/utils';

export const money = (p: Pick<ProductDTO, 'price' | 'currency'>) =>
  p.price == null
    ? '—'
    : p.currency === 'INR' || !p.currency
      ? `₹${p.price.toLocaleString('en-IN')}`
      : `${p.currency} ${p.price.toLocaleString('en-IN')}`;

export function ProductCard({ p }: { p: ProductDTO }) {
  const out = p.stock === 0;
  return (
    <div className="flex gap-3 rounded-2xl border bg-surface p-3">
      <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-surface-muted">
        {p.imageUrl ? (
          <img
            src={p.imageUrl}
            alt=""
            className="h-full w-full object-cover"
            loading="lazy"
            referrerPolicy="no-referrer"
          />
        ) : (
          <ImageOff className="h-5 w-5 text-muted-foreground" />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-semibold">{p.name}</div>
        <div className="text-xs text-muted-foreground">
          {[p.category, p.sku].filter(Boolean).join(' · ') || ' '}
        </div>
        <div className="mt-1 flex items-center gap-2 text-sm">
          <span className="tabular font-semibold">{money(p)}</span>
          <span
            className={cn(
              'rounded-full px-2 py-0.5 text-[11px] font-medium',
              out ? 'bg-red-50 text-danger' : 'bg-primary-tint text-primary',
            )}
          >
            {out ? 'Out of stock' : p.stock != null ? `${p.stock} in stock` : 'Available'}
          </span>
        </div>
      </div>
    </div>
  );
}

export function CatalogueTab({ count, onAdd }: { count: number; onAdd: () => void }) {
  const [q, setQ] = useState('');
  const { data, isLoading } = useQuery({
    queryKey: ['products', q, count],
    queryFn: () => post<{ products: ProductDTO[] }>('/products/search', { query: q }),
    enabled: count > 0,
  });
  if (!count)
    return (
      <EmptyState
        icon={Package}
        title="No products yet"
        description="Add a spreadsheet or Google Sheet as Products. The AI quotes names, prices and stock from it."
        action={
          <Button onClick={onAdd}>
            <Plus /> Add a catalogue
          </Button>
        }
      />
    );
  return (
    <div className="grid gap-4">
      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search like a customer would"
          className="pl-9"
          maxLength={300}
          aria-label="Search products"
        />
      </div>
      {isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-24 rounded-2xl" />
          ))}
        </div>
      ) : data?.products.length ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {data.products.map((p) => (
            <ProductCard key={`${p.sku ?? ''}-${p.name}`} p={p} />
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">No products match “{q}”.</p>
      )}
      <p className="text-xs text-muted-foreground">
        Showing up to 50 products. The AI can search all {count.toLocaleString('en-IN')}.
      </p>
    </div>
  );
}
