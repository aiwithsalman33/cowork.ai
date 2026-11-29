'use client';
import { useState } from 'react';
import { Search } from 'lucide-react';
import { SectionCard } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ApiError, post } from '@/lib/api';

type Hit = { documentName: string; heading: string | null; content: string };

/** Try a customer question and see which document excerpts the agent would get. */
export function TestTab() {
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(e: React.FormEvent) {
    e.preventDefault();
    if (!q.trim()) return;
    setBusy(true);
    setError(null);
    try {
      setHits((await post<{ results: Hit[] }>('/knowledge/search', { query: q })).results);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Search failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <SectionCard title="Test your knowledge" description="Type a question a customer might ask.">
      <form onSubmit={run} className="flex gap-2">
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Do you deliver on Sundays?"
          maxLength={500}
          aria-label="Question"
        />
        <Button type="submit" loading={busy}>
          <Search /> Search
        </Button>
      </form>
      {error && <p className="mt-3 text-sm text-danger">{error}</p>}
      {hits && (
        <div className="mt-5 space-y-3">
          {hits.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nothing found in your documents. The agent will use your Business info only.
            </p>
          ) : (
            hits.map((h, i) => (
              <div key={i} className="rounded-lg border p-3 text-sm">
                <div className="mb-1 text-xs font-semibold text-primary">
                  {h.documentName}
                  {h.heading ? ` · ${h.heading}` : ''}
                </div>
                <p className="line-clamp-5 whitespace-pre-wrap text-muted-foreground">{h.content}</p>
              </div>
            ))
          )}
        </div>
      )}
    </SectionCard>
  );
}
