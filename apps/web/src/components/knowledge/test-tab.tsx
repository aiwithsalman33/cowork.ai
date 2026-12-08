'use client';
import { useState } from 'react';
import { Search, Sparkles } from 'lucide-react';
import type { ProductDTO } from '@cowork/shared/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ApiError, post } from '@/lib/api';
import { ProductCard } from './catalogue-tab';

type Snippet = { documentName: string; heading: string | null; content: string };
type TestRes = { snippets: Snippet[]; context: string | null; products: ProductDTO[] };

/** Ask a question and see exactly which snippets and products the AI would receive. */
export function TestTab() {
  const [q, setQ] = useState('');
  const [res, setRes] = useState<TestRes | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(e: React.FormEvent) {
    e.preventDefault();
    if (!q.trim()) return;
    setBusy(true);
    setError(null);
    try {
      setRes(await post<TestRes>('/knowledge/test', { query: q }));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Search failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-6">
      <form onSubmit={run} className="flex max-w-2xl gap-2">
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Ask like a customer: Do you deliver on Sundays?"
          maxLength={500}
          aria-label="Question"
        />
        <Button type="submit" loading={busy}>
          <Search /> Test
        </Button>
      </form>
      {error && <p className="text-sm text-danger">{error}</p>}
      {res && (
        <div className="grid gap-6 lg:grid-cols-2">
          <section>
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
              <Sparkles className="h-4 w-4 text-primary" />
              {`Information the AI receives (${res.snippets.length})`}
            </h3>
            {res.snippets.length ? (
              <div className="space-y-3">
                {res.snippets.map((h, i) => (
                  <div key={i} className="rounded-2xl border bg-surface p-4 text-sm">
                    <div className="mb-1 text-xs font-semibold text-primary">
                      {h.documentName}
                      {h.heading ? ` · ${h.heading}` : ''}
                    </div>
                    <p className="line-clamp-6 whitespace-pre-wrap text-muted-foreground">{h.content}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                Nothing matched. The AI will use Business info only.
              </p>
            )}
          </section>
          <section>
            <h3 className="mb-3 text-sm font-semibold">Products it can quote ({res.products.length})</h3>
            {res.products.length ? (
              <div className="grid gap-3">
                {res.products.slice(0, 6).map((p) => (
                  <ProductCard key={`${p.sku ?? ''}-${p.name}`} p={p} />
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No products matched.</p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
